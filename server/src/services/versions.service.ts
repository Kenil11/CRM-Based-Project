import { createHash } from 'node:crypto'
import type { QueryFilter, Types } from 'mongoose'
import * as Y from 'yjs'
import { collaborationEvents } from '../collaboration/events.js'
import { safeUser } from '../core/auth.js'
import { toBuffer, toUint8Array } from '../core/binary.js'
import { AppError, notFound } from '../core/errors.js'
import { decodeObjectIdCursor, encodeCursor } from '../core/pagination.js'
import type { AuthUser } from '../core/types.js'
import { Document } from '../models/document.js'
import { DocumentVersion, type DocumentVersionRecord, type VersionKind } from '../models/document-version.js'
import { YDocumentState } from '../models/y-document-state.js'
import { extractDocumentSearchText, extractWhiteboardPages, extractWhiteboardPagesFromState, prosemirrorHtml, prosemirrorText, yStateToJSON } from './document-content.js'
import { exportDocument, exportWhiteboardPdf, type ExportFormat } from './document-export.js'
import { getDocumentFor, serializeDocument, usersById } from './resources.js'

type VersionSource = DocumentVersionRecord & { _id: Types.ObjectId }

async function nextSequence(documentId: string) {
  const latest = await DocumentVersion.findOne({ documentId }).sort({ sequence: -1 }).lean()
  return (latest?.sequence ?? 0) + 1
}

function formatVersion(version: VersionSource, userMap: Map<string, ReturnType<typeof safeUser>>) {
  return {
    id: String(version._id),
    sequence: version.sequence,
    kind: version.kind,
    name: version.name ?? null,
    createdBy: version.createdBy ? (userMap.get(String(version.createdBy)) ?? null) : null,
    createdAt: version.createdAt.toISOString(),
    wordCount: version.wordCount,
    contentHash: version.contentHash,
    restoredFromVersionId: version.restoredFromVersionId ? String(version.restoredFromVersionId) : null,
  }
}

export async function createSnapshot(
  documentId: string,
  actorId: string,
  kind: VersionKind,
  name?: string,
  restoredFromVersionId?: string,
) {
  const state = await YDocumentState.findOne({ documentId }).lean()
  if (!state) throw new AppError('SERVICE_UNAVAILABLE', 'The document collaboration state is unavailable.')

  const rawState = toBuffer(state.state)
  const ydoc = new Y.Doc()
  if (rawState.byteLength) Y.applyUpdate(ydoc, rawState)
  const json = yStateToJSON(rawState)
  const pages = extractWhiteboardPages(ydoc)
  const text = extractDocumentSearchText(ydoc)
  const previewHtml = pages.length
    ? pages.map((page) => `<section><h3>${page.title}</h3><p>${page.strokes.length} ink strokes (${page.template})</p>${page.textHtml}</section>`).join('')
    : prosemirrorHtml(json)
  return DocumentVersion.create({
    documentId,
    sequence: await nextSequence(documentId),
    kind,
    name: name ?? null,
    createdBy: actorId,
    yState: rawState,
    previewHtml,
    contentHash: state.contentHash,
    wordCount: text.trim() ? text.trim().split(/\s+/).length : 0,
    restoredFromVersionId: restoredFromVersionId ?? null,
  })
}

export async function listVersions(actor: AuthUser, documentId: string, page: { limit: number; cursor?: string }) {
  await getDocumentFor(actor, documentId, 'read', true)
  const signature = `versions:${documentId}`
  const decoded = decodeObjectIdCursor(page.cursor, signature)

  const filter: QueryFilter<DocumentVersionRecord> = { documentId }
  if (decoded) filter._id = { $lt: decoded.id }

  const rows = await DocumentVersion.find(filter).sort({ createdAt: -1, _id: -1 }).limit(page.limit + 1).lean()
  const visible = rows.slice(0, page.limit) as VersionSource[]
  const hasNextPage = rows.length > page.limit
  const userMap = await usersById(visible.map((version) => version.createdBy))

  return {
    items: visible.map((version) => formatVersion(version, userMap)),
    pageInfo: {
      hasNextPage,
      nextCursor: hasNextPage && visible.length
        ? encodeCursor({ id: String(visible.at(-1)!._id), signature })
        : null,
    },
  }
}

export async function createNamedVersion(actor: AuthUser, documentId: string, name: string) {
  await getDocumentFor(actor, documentId, 'edit')
  const version = await createSnapshot(documentId, actor.id, 'named', name)
  const userMap = await usersById([actor.id])
  return formatVersion(version.toObject() as VersionSource, userMap)
}

export async function getVersionPreview(actor: AuthUser, documentId: string, versionId: string) {
  await getDocumentFor(actor, documentId, 'read', true)
  const version = await DocumentVersion.findOne({ _id: versionId, documentId }).lean()
  if (!version) throw notFound('The version was not found.')
  const userMap = await usersById([version.createdBy])
  return {
    version: formatVersion(version as VersionSource, userMap),
    previewHtml: version.previewHtml,
  }
}

export async function restoreVersion(actor: AuthUser, documentId: string, versionId: string) {
  await getDocumentFor(actor, documentId, 'edit')
  const version = await DocumentVersion.findOne({ _id: versionId, documentId }).lean()
  if (!version) throw notFound('The version was not found.')

  await createSnapshot(documentId, actor.id, 'pre_restore', undefined, versionId)

  const ydoc = new Y.Doc()
  Y.applyUpdate(ydoc, toUint8Array(version.yState))
  const state = Buffer.from(Y.encodeStateAsUpdate(ydoc))
  const contentHash = createHash('sha256').update(state).digest('hex')

  await YDocumentState.updateOne(
    { documentId },
    {
      $set: {
        state,
        stateVector: Buffer.from(Y.encodeStateVector(ydoc)),
        contentHash,
        byteLength: state.length,
        persistedAt: new Date(),
      },
    },
  )

  const restoredText = prosemirrorText(yStateToJSON(state))
  const document = await Document.findByIdAndUpdate(
    documentId,
    { $set: { contentText: restoredText }, $inc: { contentRevision: 1 } },
    { new: true },
  ).lean()
  if (!document) throw notFound('The document was not found.')

  collaborationEvents.emit('restore', documentId)
  const userMap = await usersById([version.createdBy])
  return {
    document: await serializeDocument(document, actor, true),
    restoredVersion: formatVersion(version as VersionSource, userMap),
  }
}

export async function exportDocumentBinary(actor: AuthUser, documentId: string, format: ExportFormat) {
  const { document } = await getDocumentFor(actor, documentId)
  const persisted = await YDocumentState.findOne({ documentId }).lean()
  if (!persisted) throw new AppError('EXPORT_FAILED', 'The document collaboration state is unavailable.')

  let timer: NodeJS.Timeout | undefined
  try {
    const rawState = toUint8Array(persisted.state)
    const isWhiteboard = document.kind === 'whiteboard' && format === 'pdf'
    const output = await Promise.race([
      isWhiteboard
        ? exportWhiteboardPdf(extractWhiteboardPagesFromState(rawState), document.pageSize)
        : exportDocument(yStateToJSON(rawState), document.pageSize, format),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Export timed out.')), 30_000)
      }),
    ])
    if (output.length > 50 * 1024 * 1024) throw new Error('Export output exceeded 50 MiB.')
    const sanitizedTitle = document.title.replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_').trim().slice(0, 120) || 'document'
    return {
      output,
      contentType: format === 'docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/pdf',
      contentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(sanitizedTitle)}.${format}`,
    }
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError('EXPORT_FAILED', 'The document could not be exported.')
  } finally {
    if (timer) clearTimeout(timer)
  }
}
