import type { Server as HttpServer, IncomingMessage } from 'node:http'
import { createHash } from 'node:crypto'
import { Hocuspocus } from '@hocuspocus/server'
import { WebSocketServer, WebSocket } from 'ws'
import * as Y from 'yjs'
import { env } from '../config/env.js'
import { toUint8Array } from '../core/binary.js'
import { verifySessionCookie } from '../core/auth.js'
import { logger } from '../core/logger.js'
import type { AuthUser } from '../core/types.js'
import { Document } from '../models/document.js'
import { DocumentVersion } from '../models/document-version.js'
import { User } from '../models/user.js'
import { YDocumentState } from '../models/y-document-state.js'
import { extractDocumentSearchText } from '../services/document-content.js'
import { setDocumentCollaborators } from '../services/presence.js'
import { effectivePermission, getDocumentFor } from '../services/resources.js'
import { createSnapshot } from '../services/versions.service.js'
import { collaborationEvents } from './events.js'

type ConnectionContext = { user: AuthUser; documentId: string; collaborationRole: 'read' | 'write' }
const idleTimers = new Map<string, NodeJS.Timeout>()

async function persist(documentId: string, ydoc: Y.Doc) {
  const state = Buffer.from(Y.encodeStateAsUpdate(ydoc))
  const stateVector = Buffer.from(Y.encodeStateVector(ydoc))
  const contentHash = createHash('sha256').update(state).digest('hex')
  await YDocumentState.findOneAndUpdate(
    { documentId },
    { $set: { state, stateVector, contentHash, byteLength: state.length, persistedAt: new Date() } },
    { upsert: true },
  )
  const text = extractDocumentSearchText(ydoc)
  await Document.updateOne({ _id: documentId }, { $set: { contentText: text }, $inc: { contentRevision: 1 } })
}

async function automaticSnapshot(documentId: string, actorId: string) {
  const [resource, state] = await Promise.all([
    Document.findById(documentId).lean(),
    YDocumentState.findOne({ documentId }).lean(),
  ])
  if (!resource || !state) return
  const last = await DocumentVersion.findOne({ documentId }).sort({ sequence: -1 }).lean()
  if (last?.contentHash === state.contentHash) return
  const elapsed = resource.lastSnapshotAt ? Date.now() - resource.lastSnapshotAt.getTime() : Number.POSITIVE_INFINITY
  if (elapsed < 15 * 60_000 && idleTimers.has(documentId)) return
  await createSnapshot(documentId, actorId, 'automatic')
  await Document.updateOne({ _id: documentId }, { $set: { lastSnapshotAt: new Date() } })
}

function closeCodeFor(error: unknown) {
  const code = (error as { code?: string })?.code
  if (code === 'AUTH_REQUIRED') return 4401
  if (code === 'NOT_FOUND') return 4404
  return 4403
}

export function attachCollaboration(httpServer: HttpServer) {
  const connections = new Map<WebSocket, ConnectionContext>()
  const syncPresenceFor = (documentId: string) => {
    const activeIds: string[] = []
    for (const ctx of connections.values()) {
      if (ctx.documentId === documentId) activeIds.push(ctx.user.id)
    }
    setDocumentCollaborators(documentId, activeIds)
  }

  const hocuspocus = new Hocuspocus({
    debounce: 2000,
    maxDebounce: 10000,
    async onLoadDocument(data: any) {
      const context = data.context as ConnectionContext
      const state = await YDocumentState.findOne({ documentId: context.documentId }).lean()
      const ydoc = new Y.Doc()
      const rawState = state ? toUint8Array(state.state) : new Uint8Array(0)
      if (rawState.byteLength) Y.applyUpdate(ydoc, rawState)
      else ydoc.getXmlFragment('default')
      return ydoc
    },
    async onAuthenticate(data: any) {
      const context = data.context as ConnectionContext
      if (data.documentName !== `document:${context.documentId}`) throw new Error('invalid collaboration document name')
      const { document } = await getDocumentFor(context.user, context.documentId)
      const permission = effectivePermission(document, context.user)
      context.collaborationRole = ['admin', 'owner', 'editor'].includes(permission || '') ? 'write' : 'read'
      data.connectionConfig.readOnly = context.collaborationRole === 'read'
      return context
    },
    async beforeHandleMessage(data: any) {
      const context = data.context as ConnectionContext
      if (context.collaborationRole === 'read') data.connection.readOnly = true
    },
    async onChange(data: any) {
      const context = data.context as ConnectionContext
      if (context.collaborationRole === 'read') {
        logger.warn('read-only collaboration update rejected', { documentId: context.documentId, userId: context.user.id })
        throw new Error('read-only collaboration session')
      }
      const existing = idleTimers.get(context.documentId)
      if (existing) clearTimeout(existing)
      idleTimers.set(
        context.documentId,
        setTimeout(() => {
          idleTimers.delete(context.documentId)
          void automaticSnapshot(context.documentId, context.user.id)
        }, 2 * 60_000),
      )
    },
    async onStoreDocument(data: any) {
      const context = data.context as ConnectionContext
      await persist(context.documentId, data.document)
      await automaticSnapshot(context.documentId, context.user.id)
    },
  } as any)

  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 })
  httpServer.on('upgrade', (request: IncomingMessage, socket, head) => {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`)
    if (url.pathname !== '/api/v1/collaboration') return
    wss.handleUpgrade(request, socket, head, (websocket) => {
      const pendingMessages: Array<{ data: unknown; isBinary: boolean }> = []
      const captureMessage = (data: unknown, isBinary: boolean) => {
        if (pendingMessages.length < 64) pendingMessages.push({ data, isBinary })
      }
      websocket.on('message', captureMessage)
      void (async () => {
        const documentId = url.searchParams.get('documentId')
        if (!documentId || !/^[a-f\d]{24}$/i.test(documentId) || [...url.searchParams.keys()].some((key) => key !== 'documentId')) {
          websocket.off('message', captureMessage)
          return websocket.close(4400, 'Invalid collaboration request')
        }
        const origin = request.headers.origin
        if (origin && !env.corsOrigins.includes(origin)) {
          websocket.off('message', captureMessage)
          return websocket.close(4403, 'Origin not allowed')
        }
        const user = await verifySessionCookie(request.headers.cookie)
        if (!user) {
          websocket.off('message', captureMessage)
          return websocket.close(4401, 'Authentication required')
        }
        try {
          const { document } = await getDocumentFor(user, documentId)
          const permission = effectivePermission(document, user)
          const context: ConnectionContext = {
            user,
            documentId,
            collaborationRole: ['admin', 'owner', 'editor'].includes(permission || '') ? 'write' : 'read',
          }
          connections.set(websocket, context)
          syncPresenceFor(documentId)
          websocket.once('close', () => {
            connections.delete(websocket)
            syncPresenceFor(documentId)
          })
          websocket.off('message', captureMessage)
          ;(hocuspocus as any).handleConnection(websocket, request, context)
          for (const frame of pendingMessages) {
            websocket.emit('message', frame.data, frame.isBinary)
          }
        } catch (error) {
          websocket.off('message', captureMessage)
          websocket.close(closeCodeFor(error), 'Collaboration access denied')
        }
      })().catch((error) => {
        websocket.off('message', captureMessage)
        logger.error('collaboration upgrade failed', { error: error instanceof Error ? error.message : String(error) })
        websocket.close(4500, 'Temporary collaboration error')
      })
    })
  })

  async function revalidateConnection(client: WebSocket, context: ConnectionContext) {
    try {
      const current = await User.findById(context.user.id).lean()
      if (!current || !current.isActive || current.tokenVersion !== context.user.tokenVersion) {
        return client.close(4401, 'Session invalidated')
      }
      context.user = {
        id: String(current._id),
        email: current.email,
        displayName: current.displayName,
        role: current.role,
        avatarUrl: current.avatarUrl ?? null,
        isActive: true,
        tokenVersion: current.tokenVersion,
      }
      const { document } = await getDocumentFor(context.user, context.documentId)
      const permission = effectivePermission(document, context.user)
      const nextRole = ['admin', 'owner', 'editor'].includes(permission || '') ? 'write' : 'read'
      if (context.collaborationRole === 'write' && nextRole === 'read') {
        return client.close(4403, 'Edit permission revoked')
      }
      context.collaborationRole = nextRole
    } catch (error) {
      client.close(closeCodeFor(error), 'Permission revoked')
    }
  }

  const restoreHandler = (documentId: string) => {
    for (const [client, context] of connections) {
      if (context.documentId === documentId) client.close(4409, 'Document state restored')
    }
  }
  const deletedHandler = (documentId: string) => {
    for (const [client, context] of connections) {
      if (context.documentId === documentId) client.close(4404, 'Document deleted')
    }
  }
  const permissionHandler = ({ documentId, userId }: { documentId: string; userId?: string }) => {
    for (const [client, context] of connections) {
      if (context.documentId === documentId && (!userId || context.user.id === userId)) {
        void revalidateConnection(client, context)
      }
    }
  }
  const userRevokedHandler = (userId: string) => {
    for (const [client, context] of connections) {
      if (context.user.id === userId) void revalidateConnection(client, context)
    }
  }

  collaborationEvents.on('restore', restoreHandler)
  collaborationEvents.on('deleted', deletedHandler)
  collaborationEvents.on('permissionChanged', permissionHandler)
  collaborationEvents.on('userRevoked', userRevokedHandler)

  const permissionTimer = setInterval(() => {
    for (const [client, context] of connections) {
      void revalidateConnection(client, context)
    }
  }, 60_000)
  permissionTimer.unref()

  return {
    async close() {
      collaborationEvents.off('restore', restoreHandler)
      collaborationEvents.off('deleted', deletedHandler)
      collaborationEvents.off('permissionChanged', permissionHandler)
      collaborationEvents.off('userRevoked', userRevokedHandler)
      clearInterval(permissionTimer)
      for (const timer of idleTimers.values()) clearTimeout(timer)
      idleTimers.clear()
      for (const client of wss.clients) client.close(1001, 'Server shutting down')
      await new Promise<void>((resolve) => wss.close(() => resolve()))
      hocuspocus.closeConnections()
    },
  }
}
