import * as Y from 'yjs'
import type { safeUser } from '../core/auth.js'
import { toUint8Array } from '../core/binary.js'
import { AppError, forbidden, notFound } from '../core/errors.js'
import { decodeCursor, encodeCursor } from '../core/pagination.js'
import type { AuthUser } from '../core/types.js'
import { CommentMessage } from '../models/comment-message.js'
import { CommentThread } from '../models/comment-thread.js'
import { Notification } from '../models/notification.js'
import { User } from '../models/user.js'
import { YDocumentState } from '../models/y-document-state.js'
import { getDocumentFor, isUserAccessibleToResource, usersById } from './resources.js'

function formatMessage(
  message: Record<string, any>,
  actor: AuthUser,
  userMap: Map<string, ReturnType<typeof safeUser>>,
) {
  return {
    id: String(message._id),
    author: userMap.get(String(message.authorId)) ?? null,
    body: message.deletedAt ? '' : message.body,
    mentionUserIds: message.mentionUserIds.map(String),
    editedAt: message.editedAt?.toISOString() ?? null,
    deletedAt: message.deletedAt?.toISOString() ?? null,
    createdAt: message.createdAt.toISOString(),
    canEdit: actor.role === 'admin' || String(message.authorId) === actor.id,
    canDelete: actor.role === 'admin' || String(message.authorId) === actor.id,
  }
}

async function serializeThreads(threads: Array<Record<string, any>>, actor: AuthUser, permission: string) {
  if (!threads.length) return []
  const threadIds = threads.map((thread) => thread._id)
  const messages = await CommentMessage.find({ threadId: { $in: threadIds } }).sort({ createdAt: 1 }).lean()

  const userIds = [
    ...threads.flatMap((thread) => [thread.createdBy, thread.resolvedBy]),
    ...messages.map((message) => message.authorId),
  ]
  const userMap = await usersById(userIds)

  const messagesByThread = new Map<string, Array<Record<string, any>>>()
  for (const message of messages) {
    const key = String(message.threadId)
    const list = messagesByThread.get(key) ?? []
    list.push(message)
    messagesByThread.set(key, list)
  }

  return threads.map((thread) => ({
    id: String(thread._id),
    documentId: String(thread.documentId),
    anchor: thread.anchor,
    createdBy: userMap.get(String(thread.createdBy)) ?? null,
    messages: (messagesByThread.get(String(thread._id)) ?? []).map((message) => formatMessage(message, actor, userMap)),
    resolvedAt: thread.resolvedAt?.toISOString() ?? null,
    resolvedBy: thread.resolvedBy ? (userMap.get(String(thread.resolvedBy)) ?? null) : null,
    canResolve: ['admin', 'owner', 'editor'].includes(permission) || String(thread.createdBy) === actor.id,
    createdAt: thread.createdAt.toISOString(),
    updatedAt: thread.updatedAt.toISOString(),
  }))
}

async function validateMentions(document: Record<string, any>, ids: string[]) {
  if (!ids.length) return
  const unique = [...new Set(ids)]
  const users = await User.find({ _id: { $in: unique }, isActive: true }).select('_id role').lean()
  if (users.length !== unique.length || !users.every((user) => isUserAccessibleToResource(document, user))) {
    throw new AppError('VALIDATION_ERROR', 'One or more mentioned users are not active or accessible.')
  }
}

async function notifyMentions(ids: string[], actor: AuthUser, document: Record<string, any>, threadId: string) {
  const targets = [...new Set(ids)].filter((id) => id !== actor.id)
  if (!targets.length) return
  await Notification.insertMany(
    targets.map((userId) => ({
      userId,
      type: 'mention',
      actorId: actor.id,
      resourceType: 'document',
      resourceId: document._id,
      commentThreadId: threadId,
      payload: { title: document.title },
    })),
  )
}

function buildTypeOrderMap(ydoc: Y.Doc) {
  const order = new Map<unknown, number>()
  let counter = 0
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return
    order.set(node, counter++)
    if (node instanceof Y.XmlFragment || node instanceof Y.XmlElement) {
      let child = node._first
      while (child) {
        if (!child.deleted && child.content && 'type' in child.content) {
          visit((child.content as { type: unknown }).type)
        }
        child = child.right
      }
    }
  }
  visit(ydoc.getXmlFragment('default'))
  return order
}

function resolveAnchorOrder(thread: Record<string, any>, ydoc: Y.Doc, orderMap: Map<unknown, number>): number | null {
  try {
    const bytes = Buffer.from(String(thread.anchor?.startRelativePosition || ''), 'base64')
    if (!bytes.length) return null
    const rel = Y.decodeRelativePosition(new Uint8Array(bytes))
    const abs = Y.createAbsolutePositionFromRelativePosition(rel, ydoc)
    if (!abs) return null
    const typeOrder = orderMap.get(abs.type)
    if (typeOrder === undefined) return null
    return typeOrder * 1_000_000 + abs.index
  } catch {
    return null
  }
}

export async function listComments(
  actor: AuthUser,
  documentId: string,
  q: { limit: number; cursor?: string; status: 'open' | 'resolved' | 'all' },
) {
  const { permission } = await getDocumentFor(actor, documentId)
  const signature = `comments:${documentId}:${q.status}`
  const decoded = decodeCursor(q.cursor, signature)
  const offset = decoded?.offset ?? 0

  const filter: Record<string, any> = { documentId }
  if (q.status !== 'all') filter.resolvedAt = q.status === 'open' ? null : { $ne: null }

  const [rows, yState] = await Promise.all([
    CommentThread.find(filter).sort({ createdAt: 1, _id: 1 }).lean(),
    YDocumentState.findOne({ documentId }).lean(),
  ])

  const rawState = yState ? toUint8Array(yState.state) : new Uint8Array(0)
  if (rawState.byteLength && rows.length > 1) {
    const ydoc = new Y.Doc()
    Y.applyUpdate(ydoc, rawState)
    const orderMap = buildTypeOrderMap(ydoc)
    const positionMap = new Map(rows.map((row) => [String(row._id), resolveAnchorOrder(row, ydoc, orderMap)]))
    rows.sort((a, b) => {
      const aPos = positionMap.get(String(a._id)) ?? null
      const bPos = positionMap.get(String(b._id)) ?? null
      if (aPos !== null && bPos !== null && aPos !== bPos) return aPos - bPos
      if (aPos !== null && bPos === null) return -1
      if (aPos === null && bPos !== null) return 1
      return a.createdAt.getTime() - b.createdAt.getTime()
    })
  }

  const visible = rows.slice(offset, offset + q.limit)
  const hasNextPage = rows.length > offset + q.limit
  return {
    items: await serializeThreads(visible, actor, permission),
    pageInfo: {
      hasNextPage,
      nextCursor: hasNextPage && visible.length
        ? encodeCursor({ id: String(visible.at(-1)!._id), offset: offset + q.limit, signature })
        : null,
    },
  }
}

export async function createComment(
  actor: AuthUser,
  documentId: string,
  input: { anchor: { startRelativePosition: string; endRelativePosition: string; quote: string }; body: string; mentionUserIds: string[] },
) {
  const { document, permission } = await getDocumentFor(actor, documentId)
  await validateMentions(document, input.mentionUserIds)
  const thread = await CommentThread.create({ documentId, anchor: input.anchor, createdBy: actor.id })
  await CommentMessage.create({ threadId: thread._id, authorId: actor.id, body: input.body, mentionUserIds: input.mentionUserIds })
  await notifyMentions(input.mentionUserIds, actor, document, String(thread._id))
  const [serialized] = await serializeThreads([thread.toObject()], actor, permission)
  return serialized
}

export async function replyToComment(
  actor: AuthUser,
  documentId: string,
  threadId: string,
  input: { body: string; mentionUserIds: string[] },
) {
  const { document } = await getDocumentFor(actor, documentId)
  const thread = await CommentThread.findOne({ _id: threadId, documentId }).lean()
  if (!thread) throw notFound('The comment thread was not found.')
  await validateMentions(document, input.mentionUserIds)
  const message = await CommentMessage.create({
    threadId,
    authorId: actor.id,
    body: input.body,
    mentionUserIds: input.mentionUserIds,
  })
  await notifyMentions(input.mentionUserIds, actor, document, threadId)
  const userMap = await usersById([actor.id])
  return formatMessage(message.toObject(), actor, userMap)
}

export async function editCommentMessage(
  actor: AuthUser,
  documentId: string,
  threadId: string,
  messageId: string,
  input: { body: string; mentionUserIds: string[] },
) {
  const { document } = await getDocumentFor(actor, documentId)
  const thread = await CommentThread.findOne({ _id: threadId, documentId }).lean()
  if (!thread) throw notFound('The comment thread was not found.')
  const message = await CommentMessage.findOne({ _id: messageId, threadId })
  if (!message) throw notFound('The comment message was not found.')
  if (actor.role !== 'admin' && String(message.authorId) !== actor.id) throw forbidden()
  await validateMentions(document, input.mentionUserIds)
  message.body = input.body
  message.mentionUserIds = input.mentionUserIds as any
  message.editedAt = new Date()
  await message.save()
  await notifyMentions(input.mentionUserIds, actor, document, threadId)
  const userMap = await usersById([message.authorId])
  return formatMessage(message.toObject(), actor, userMap)
}

export async function deleteCommentMessage(
  actor: AuthUser,
  documentId: string,
  threadId: string,
  messageId: string,
) {
  await getDocumentFor(actor, documentId)
  const thread = await CommentThread.findOne({ _id: threadId, documentId }).lean()
  if (!thread) throw notFound('The comment thread was not found.')
  const message = await CommentMessage.findOne({ _id: messageId, threadId })
  if (!message) throw notFound('The comment message was not found.')
  if (actor.role !== 'admin' && String(message.authorId) !== actor.id) throw forbidden()
  message.deletedAt = new Date()
  message.body = ''
  message.mentionUserIds = [] as any
  await message.save()
}

export async function resolveCommentThread(
  actor: AuthUser,
  documentId: string,
  threadId: string,
  resolved: boolean,
) {
  const { permission } = await getDocumentFor(actor, documentId)
  const thread = await CommentThread.findOne({ _id: threadId, documentId })
  if (!thread) throw notFound('The comment thread was not found.')
  if (!['admin', 'owner', 'editor'].includes(permission) && String(thread.createdBy) !== actor.id) throw forbidden()
  thread.resolvedAt = resolved ? new Date() : null
  thread.resolvedBy = resolved ? (actor.id as any) : null
  await thread.save()
  const [serialized] = await serializeThreads([thread.toObject()], actor, permission)
  return serialized
}
