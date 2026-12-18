import { createHash } from 'node:crypto'
import * as Y from 'yjs'
import { collaborationEvents } from '../collaboration/events.js'
import { toBuffer } from '../core/binary.js'
import { AppError } from '../core/errors.js'
import { decodeCursor, encodeCursor } from '../core/pagination.js'
import { escapeRegex } from '../core/schemas.js'
import type { AuthUser } from '../core/types.js'
import { Document, type DocumentKind } from '../models/document.js'
import { DocumentActivity } from '../models/document-activity.js'
import { YDocumentState } from '../models/y-document-state.js'
import {
  accessibleFilter,
  createResourceShare,
  getDocumentFor,
  listResourceShares,
  removeResourceShare,
  serializeDocument,
  serializeDocuments,
  updateResourceShare,
} from './resources.js'

const etagFor = (revision: number) => `"${revision}"`

export type PaperTemplate = 'blank' | 'lined' | 'grid' | 'dotted'

export async function createEmptyYState(
  documentId: string,
  kind: DocumentKind = 'document',
  initialTemplate: PaperTemplate = 'lined',
) {
  const ydoc = new Y.Doc()
  ydoc.getXmlFragment('default')
  if (kind === 'whiteboard') {
    const pageOrder = ydoc.getArray<string>('inkPageOrder')
    const pageMeta = ydoc.getMap<Record<string, unknown>>('inkPageMeta')
    pageOrder.push(['page-1'])
    pageMeta.set('page-1', { id: 'page-1', title: 'Page 1', template: initialTemplate, width: 960, height: 1240 })
    ydoc.getArray('inkStrokes:page-1')
    ydoc.getXmlFragment('pageText:page-1')
  }
  const state = Buffer.from(Y.encodeStateAsUpdate(ydoc))
  await YDocumentState.create({
    documentId,
    state,
    stateVector: Buffer.from(Y.encodeStateVector(ydoc)),
    contentHash: createHash('sha256').update(state).digest('hex'),
    byteLength: state.length,
  })
}

export interface ListDocumentsInput {
  limit: number
  cursor?: string
  search?: string
  view: 'active' | 'trash'
  starred?: 'true' | 'false'
  sort: 'title' | 'createdAt' | 'updatedAt' | 'lastOpenedAt'
  order: 'asc' | 'desc'
  kind?: DocumentKind
}

export async function listDocuments(user: AuthUser, q: ListDocumentsInput) {
  const kind = q.kind ?? 'document'
  const signature = `docs:${kind}:${q.view}:${q.starred ?? ''}:${q.sort}:${q.order}:${q.search ?? ''}`
  const decoded = decodeCursor(q.cursor, signature)
  const offset = decoded?.offset ?? 0

  const filter: Record<string, any> = {
    ...accessibleFilter(user),
    kind: kind === 'whiteboard' ? 'whiteboard' : { $ne: 'whiteboard' },
    deletedAt: q.view === 'trash' ? { $ne: null } : null,
  }
  if (q.search) {
    const regex = { $regex: escapeRegex(q.search), $options: 'i' }
    filter.$or = [{ title: regex }, { contentText: regex }]
  }
  if (q.starred) {
    filter.starredBy = q.starred === 'true' ? user.id : { $ne: user.id }
  }

  const dir = q.order === 'asc' ? 1 : -1

  if (q.sort === 'lastOpenedAt') {
    const docs = await Document.find(filter).sort({ updatedAt: dir, _id: dir }).lean()
    const activities = docs.length
      ? await DocumentActivity.find({ userId: user.id, documentId: { $in: docs.map((doc) => doc._id) } }).lean()
      : []
    const activityMap = new Map(activities.map((activity) => [String(activity.documentId), activity.lastOpenedAt]))

    docs.sort((a, b) => {
      const aOpened = activityMap.get(String(a._id))?.getTime() ?? null
      const bOpened = activityMap.get(String(b._id))?.getTime() ?? null
      if (aOpened !== null && bOpened !== null && aOpened !== bOpened) {
        return (aOpened - bOpened) * dir
      }
      if (aOpened !== null && bOpened === null) return -1
      if (aOpened === null && bOpened !== null) return 1
      const updatedDiff = (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) * dir
      if (updatedDiff !== 0) return updatedDiff
      return String(a._id).localeCompare(String(b._id)) * dir
    })

    const visible = docs.slice(offset, offset + q.limit)
    const hasNextPage = docs.length > offset + q.limit
    const items = await serializeDocuments(visible, user, false, activityMap)
    return {
      items,
      pageInfo: {
        hasNextPage,
        nextCursor: hasNextPage && visible.length
          ? encodeCursor({ id: String(visible.at(-1)!._id), offset: offset + q.limit, signature })
          : null,
      },
    }
  }

  let query = Document.find(filter).sort({ [q.sort]: dir, _id: dir }).skip(offset).limit(q.limit + 1)
  if (q.sort === 'title') query = query.collation({ locale: 'en', strength: 2 })
  const rows = await query.lean()
  const visible = rows.slice(0, q.limit)
  const hasNextPage = rows.length > q.limit
  const items = await serializeDocuments(visible, user)
  return {
    items,
    pageInfo: {
      hasNextPage,
      nextCursor: hasNextPage && visible.length
        ? encodeCursor({ id: String(visible.at(-1)!._id), offset: offset + q.limit, signature })
        : null,
    },
  }
}

export async function createDocument(
  user: AuthUser,
  input: { title?: string; pageSize?: 'a4' | 'letter'; kind?: DocumentKind; template?: PaperTemplate },
) {
  if (user.role === 'viewer') throw new AppError('FORBIDDEN', 'Viewers cannot create documents.')
  const kind: DocumentKind = input.kind ?? 'document'
  const defaultTitle = kind === 'whiteboard' ? 'Untitled whiteboard' : 'Untitled document'
  const document = await Document.create({
    title: input.title || defaultTitle,
    kind,
    pageSize: input.pageSize || 'a4',
    ownerId: user.id,
  })
  await createEmptyYState(String(document._id), kind, input.template ?? 'lined')
  const detail = await serializeDocument(document.toObject(), user, true)
  return { document: detail, etag: etagFor(document.contentRevision) }
}

export async function getDocument(user: AuthUser, documentId: string) {
  const { document, permission } = await getDocumentFor(user, documentId, 'read', true)
  if (!document.deletedAt) {
    await DocumentActivity.findOneAndUpdate(
      { documentId, userId: user.id },
      { $set: { lastOpenedAt: new Date() } },
      { upsert: true },
    )
  }
  const detail = await serializeDocument(document, user, ['admin', 'owner'].includes(permission))
  return { document: detail, etag: etagFor(document.contentRevision) }
}

export async function updateDocument(
  user: AuthUser,
  documentId: string,
  input: { title?: string; pageSize?: 'a4' | 'letter' },
  ifMatch?: string,
) {
  const { document, permission } = await getDocumentFor(user, documentId, 'edit')
  const includeShares = ['admin', 'owner'].includes(permission)
  if (ifMatch && ifMatch !== etagFor(document.contentRevision)) {
    throw new AppError('CONFLICT', 'The document changed elsewhere.', {
      current: await serializeDocument(document, user, includeShares),
    })
  }
  const updated = await Document.findByIdAndUpdate(
    documentId,
    { $set: input, $inc: { contentRevision: 1 } },
    { new: true },
  ).lean()
  return {
    document: await serializeDocument(updated!, user, includeShares),
    etag: etagFor(updated!.contentRevision),
  }
}

export async function duplicateDocument(user: AuthUser, documentId: string) {
  if (user.role === 'viewer') throw new AppError('FORBIDDEN', 'Viewers cannot create documents.')
  const { document } = await getDocumentFor(user, documentId)
  const copy = await Document.create({
    title: `Copy of ${document.title}`.slice(0, 150),
    kind: document.kind ?? 'document',
    pageSize: document.pageSize,
    ownerId: user.id,
    contentText: document.contentText,
  })
  const state = await YDocumentState.findOne({ documentId }).lean()
  if (state) {
    await YDocumentState.create({
      documentId: copy._id,
      state: toBuffer(state.state),
      stateVector: toBuffer(state.stateVector),
      contentHash: state.contentHash,
      byteLength: state.byteLength,
    })
  } else {
    await createEmptyYState(String(copy._id))
  }
  return serializeDocument(copy.toObject(), user, true)
}

export async function starDocument(user: AuthUser, documentId: string, starred: boolean) {
  await getDocumentFor(user, documentId)
  await Document.updateOne(
    { _id: documentId },
    starred ? { $addToSet: { starredBy: user.id } } : { $pull: { starredBy: user.id } },
  )
  return { isStarred: starred }
}

export async function trashDocument(user: AuthUser, documentId: string) {
  const { document } = await getDocumentFor(user, documentId, 'own', true)
  if (!document.deletedAt) {
    await Document.updateOne({ _id: documentId }, { $set: { deletedAt: new Date(), deletedBy: user.id } })
    collaborationEvents.emit('deleted', documentId)
  }
}

export async function restoreDocument(user: AuthUser, documentId: string) {
  const { document } = await getDocumentFor(user, documentId, 'own', true)
  if (!document.deletedAt) throw new AppError('CONFLICT', 'The document is not in trash.')
  const updated = await Document.findByIdAndUpdate(
    documentId,
    { $set: { deletedAt: null, deletedBy: null }, $inc: { contentRevision: 1 } },
    { new: true },
  ).lean()
  return serializeDocument(updated!, user, true)
}

export const listDocumentShares = (user: AuthUser, documentId: string) => listResourceShares('document', user, documentId)
export const addDocumentShare = (user: AuthUser, documentId: string, targetUserId: string, permission: 'editor' | 'viewer') =>
  createResourceShare('document', user, documentId, targetUserId, permission)
export const updateDocumentShare = (user: AuthUser, documentId: string, targetUserId: string, permission: 'editor' | 'viewer') =>
  updateResourceShare('document', user, documentId, targetUserId, permission)
export const removeDocumentShare = (user: AuthUser, documentId: string, targetUserId: string) =>
  removeResourceShare('document', user, documentId, targetUserId)
