import { Document } from '../models/document.js'
import { DocumentActivity } from '../models/document-activity.js'
import { Note } from '../models/note.js'
import { Notification } from '../models/notification.js'
import { Spreadsheet } from '../models/spreadsheet.js'
import { User } from '../models/user.js'
import { collaborationEvents } from '../collaboration/events.js'
import { AppError, forbidden, notFound } from '../core/errors.js'
import type { AuthUser } from '../core/types.js'
import { safeUser } from '../core/auth.js'
import { getActiveCollaboratorCount } from './presence.js'

type Resource = Record<string, any>
export type EffectivePermission = 'admin' | 'owner' | 'editor' | 'viewer'
export type ShareResourceType = 'document' | 'note' | 'spreadsheet'

export function effectivePermission(resource: Resource, user: AuthUser): EffectivePermission | null {
  if (user.role === 'admin') return 'admin'
  if (String(resource.ownerId?._id ?? resource.ownerId) === user.id) return 'owner'
  const share = resource.shares?.find((entry: any) => String(entry.userId?._id ?? entry.userId) === user.id)
  if (!share) return null
  return user.role === 'viewer' ? 'viewer' : share.permission
}

export function accessibleFilter(user: AuthUser) {
  return user.role === 'admin' ? {} : { $or: [{ ownerId: user.id }, { 'shares.userId': user.id }] }
}

export function isUserAccessibleToResource(resource: Resource, user: { _id: unknown; role: string }) {
  if (user.role === 'admin') return true
  const userId = String(user._id)
  if (String(resource.ownerId?._id ?? resource.ownerId) === userId) return true
  return (resource.shares || []).some((entry: any) => String(entry.userId?._id ?? entry.userId) === userId)
}

export async function getDocumentFor(user: AuthUser, id: string, operation: 'read' | 'edit' | 'own' = 'read', allowDeleted = false) {
  const document = await Document.findById(id).lean()
  if (!document) throw notFound('The document was not found.')
  const permission = effectivePermission(document, user)
  if (!permission) throw notFound('The document was not found.')
  if (document.deletedAt && !(allowDeleted && ['admin', 'owner'].includes(permission))) throw notFound('The document was not found.')
  if (operation === 'edit' && !['admin', 'owner', 'editor'].includes(permission)) throw forbidden()
  if (operation === 'own' && !['admin', 'owner'].includes(permission)) throw forbidden()
  return { document, permission }
}

export async function getNoteFor(user: AuthUser, id: string, operation: 'read' | 'edit' | 'own' = 'read', allowDeleted = false) {
  const note = await Note.findById(id).lean()
  if (!note) throw notFound('The note was not found.')
  const permission = effectivePermission(note, user)
  if (!permission) throw notFound('The note was not found.')
  if (note.deletedAt && !(allowDeleted && ['admin', 'owner'].includes(permission))) throw notFound('The note was not found.')
  if (operation === 'edit' && !['admin', 'owner', 'editor'].includes(permission)) throw forbidden()
  if (operation === 'own' && !['admin', 'owner'].includes(permission)) throw forbidden()
  return { note, permission }
}

export async function getSpreadsheetFor(user: AuthUser, id: string, operation: 'read' | 'edit' | 'own' = 'read', allowDeleted = false) {
  const spreadsheet = await Spreadsheet.findById(id).lean()
  if (!spreadsheet) throw notFound('The spreadsheet was not found.')
  const permission = effectivePermission(spreadsheet, user)
  if (!permission) throw notFound('The spreadsheet was not found.')
  if (spreadsheet.deletedAt && !(allowDeleted && ['admin', 'owner'].includes(permission))) throw notFound('The spreadsheet was not found.')
  if (operation === 'edit' && !['admin', 'owner', 'editor'].includes(permission)) throw forbidden()
  if (operation === 'own' && !['admin', 'owner'].includes(permission)) throw forbidden()
  return { spreadsheet, permission }
}

export async function usersById(ids: unknown[]) {
  const uniqueIds = [...new Set(ids.filter(Boolean).map(String))]
  if (!uniqueIds.length) return new Map<string, ReturnType<typeof safeUser>>()
  const users = await User.find({ _id: { $in: uniqueIds } }).lean()
  return new Map(users.map((user) => [String(user._id), safeUser(user)]))
}

export async function serializeShares(resource: Resource, userMap?: Map<string, ReturnType<typeof safeUser>>) {
  const map = userMap ?? await usersById((resource.shares || []).map((share: any) => share.userId))
  return (resource.shares || []).flatMap((share: any) => {
    const user = map.get(String(share.userId))
    if (!user) return []
    return [{ user, permission: share.permission, createdAt: new Date(share.createdAt).toISOString() }]
  })
}

function buildDocumentPayload(
  document: Resource,
  user: AuthUser,
  userMap: Map<string, ReturnType<typeof safeUser>>,
  lastOpenedAt: Date | null,
  includeShares: boolean,
) {
  const permission = effectivePermission(document, user)!
  const shares = includeShares
    ? (document.shares || []).flatMap((share: any) => {
        const member = userMap.get(String(share.userId))
        if (!member) return []
        return [{ user: member, permission: share.permission, createdAt: new Date(share.createdAt).toISOString() }]
      })
    : []
  return {
    id: String(document._id),
    title: document.title,
    kind: (document.kind as 'document' | 'whiteboard') || 'document',
    pageSize: document.pageSize,
    owner: userMap.get(String(document.ownerId)) ?? null,
    effectivePermission: permission,
    isStarred: (document.starredBy || []).some((id: unknown) => String(id) === user.id),
    isDeleted: Boolean(document.deletedAt),
    createdAt: new Date(document.createdAt).toISOString(),
    updatedAt: new Date(document.updatedAt).toISOString(),
    lastOpenedAt: lastOpenedAt ? new Date(lastOpenedAt).toISOString() : null,
    excerpt: String(document.contentText || '').slice(0, 240),
    activeCollaboratorCount: getActiveCollaboratorCount(String(document._id)),
    shares,
    contentRevision: document.contentRevision,
    deletedAt: document.deletedAt ? new Date(document.deletedAt).toISOString() : null,
  }
}

export async function serializeDocuments(
  documents: Resource[],
  user: AuthUser,
  includeShares = false,
  activityOverride?: Map<string, Date | null>,
) {
  if (!documents.length) return []
  const userIds = documents.flatMap((doc) => [
    doc.ownerId,
    ...(includeShares ? (doc.shares || []).map((share: any) => share.userId) : []),
  ])
  const [userMap, activityRows] = await Promise.all([
    usersById(userIds),
    activityOverride
      ? Promise.resolve([])
      : DocumentActivity.find({ userId: user.id, documentId: { $in: documents.map((doc) => doc._id) } }).lean(),
  ])
  const activityMap = activityOverride ?? new Map(activityRows.map((row) => [String(row.documentId), row.lastOpenedAt]))
  return documents.map((doc) => buildDocumentPayload(doc, user, userMap, activityMap.get(String(doc._id)) ?? null, includeShares))
}

export async function serializeDocument(document: Resource, user: AuthUser, includeShares = false) {
  const [serialized] = await serializeDocuments([document], user, includeShares)
  return serialized
}

function buildNotePayload(
  note: Resource,
  user: AuthUser,
  userMap: Map<string, ReturnType<typeof safeUser>>,
  detail: boolean,
) {
  const permission = effectivePermission(note, user)
  const base = {
    id: String(note._id),
    owner: userMap.get(String(note.ownerId)) ?? null,
    plainText: note.plainText,
    color: note.color,
    isPinned: note.isPinned,
    rank: note.rank,
    revision: note.revision,
    effectivePermission: permission,
    imageCount: note.images?.length || 0,
    isDeleted: Boolean(note.deletedAt),
    createdAt: new Date(note.createdAt).toISOString(),
    updatedAt: new Date(note.updatedAt).toISOString(),
  }
  if (!detail) return base
  const canSeeShares = ['admin', 'owner'].includes(permission || '')
  const shares = canSeeShares
    ? (note.shares || []).flatMap((share: any) => {
        const member = userMap.get(String(share.userId))
        if (!member) return []
        return [{ user: member, permission: share.permission, createdAt: new Date(share.createdAt).toISOString() }]
      })
    : []
  return {
    ...base,
    content: note.content,
    images: note.images || [],
    shares,
    deletedAt: note.deletedAt ? new Date(note.deletedAt).toISOString() : null,
  }
}

export async function serializeNotes(notes: Resource[], user: AuthUser, detail = false) {
  if (!notes.length) return []
  const userIds = notes.flatMap((note) => [
    note.ownerId,
    ...(detail ? (note.shares || []).map((share: any) => share.userId) : []),
  ])
  const userMap = await usersById(userIds)
  return notes.map((note) => buildNotePayload(note, user, userMap, detail))
}

export async function serializeNote(note: Resource, user: AuthUser, detail = false) {
  const [serialized] = await serializeNotes([note], user, detail)
  return serialized
}

function buildSpreadsheetPayload(
  sheet: Resource,
  user: AuthUser,
  userMap: Map<string, ReturnType<typeof safeUser>>,
  detail: boolean,
) {
  const permission = effectivePermission(sheet, user)!
  const cellKeys = Object.keys(sheet.cells || {}).filter((key) => Boolean(sheet.cells?.[key]?.raw))
  const base = {
    id: String(sheet._id),
    title: sheet.title,
    owner: userMap.get(String(sheet.ownerId)) ?? null,
    effectivePermission: permission,
    columns: sheet.columns ?? 12,
    rows: sheet.rows ?? 30,
    cellCount: cellKeys.length,
    revision: sheet.revision ?? 0,
    isStarred: (sheet.starredBy || []).some((id: unknown) => String(id) === user.id),
    isDeleted: Boolean(sheet.deletedAt),
    createdAt: new Date(sheet.createdAt).toISOString(),
    updatedAt: new Date(sheet.updatedAt).toISOString(),
  }
  if (!detail) return base
  const canSeeShares = ['admin', 'owner'].includes(permission)
  const shares = canSeeShares
    ? (sheet.shares || []).flatMap((share: any) => {
        const member = userMap.get(String(share.userId))
        if (!member) return []
        return [{ user: member, permission: share.permission, createdAt: new Date(share.createdAt).toISOString() }]
      })
    : []
  return {
    ...base,
    cells: sheet.cells || {},
    shares,
    deletedAt: sheet.deletedAt ? new Date(sheet.deletedAt).toISOString() : null,
  }
}

export async function serializeSpreadsheets(sheets: Resource[], user: AuthUser, detail = false) {
  if (!sheets.length) return []
  const userIds = sheets.flatMap((sheet) => [
    sheet.ownerId,
    ...(detail ? (sheet.shares || []).map((share: any) => share.userId) : []),
  ])
  const userMap = await usersById(userIds)
  return sheets.map((sheet) => buildSpreadsheetPayload(sheet, user, userMap, detail))
}

export async function serializeSpreadsheet(sheet: Resource, user: AuthUser, detail = false) {
  const [serialized] = await serializeSpreadsheets([sheet], user, detail)
  return serialized
}

export async function addShare(
  resourceType: ShareResourceType,
  resource: Resource,
  actor: AuthUser,
  userId: string,
  permission: 'editor' | 'viewer',
) {
  if (String(resource.ownerId) === userId || actor.id === userId) {
    throw forbidden('A resource cannot be shared with its owner or yourself.')
  }
  const target = await User.findOne({ _id: userId, isActive: true }).lean()
  if (!target) throw notFound('The user was not found.')
  const update = { $push: { shares: { userId, permission, createdAt: new Date() } } }
  if (resourceType === 'document') await Document.updateOne({ _id: resource._id }, update)
  else if (resourceType === 'spreadsheet') await Spreadsheet.updateOne({ _id: resource._id }, update)
  else await Note.updateOne({ _id: resource._id }, update)
  return target
}

export async function listResourceShares(resourceType: ShareResourceType, actor: AuthUser, resourceId: string) {
  const resource = resourceType === 'document'
    ? (await getDocumentFor(actor, resourceId, 'own', true)).document
    : resourceType === 'spreadsheet'
      ? (await getSpreadsheetFor(actor, resourceId, 'own', true)).spreadsheet
      : (await getNoteFor(actor, resourceId, 'own', true)).note
  return serializeShares(resource)
}

export async function createResourceShare(
  resourceType: ShareResourceType,
  actor: AuthUser,
  resourceId: string,
  userId: string,
  permission: 'editor' | 'viewer',
) {
  let resource: Resource
  let title: string | null = null
  if (resourceType === 'document') {
    const found = await getDocumentFor(actor, resourceId, 'own')
    resource = found.document
    title = found.document.title
  } else if (resourceType === 'spreadsheet') {
    const found = await getSpreadsheetFor(actor, resourceId, 'own')
    resource = found.spreadsheet
    title = found.spreadsheet.title
  } else {
    const found = await getNoteFor(actor, resourceId, 'own')
    resource = found.note
  }
  if (resource.shares.some((share: any) => String(share.userId) === userId)) {
    throw new AppError('CONFLICT', 'This user already has access.')
  }
  const target = await addShare(resourceType, resource, actor, userId, permission)
  const notificationResourceType = resourceType === 'document' && resource.kind === 'whiteboard' ? 'whiteboard' : resourceType
  await Notification.create({
    userId,
    type: 'share',
    actorId: actor.id,
    resourceType: notificationResourceType,
    resourceId,
    payload: { title },
  })
  return {
    user: safeUser(target),
    permission,
    createdAt: new Date().toISOString(),
  }
}

export async function updateResourceShare(
  resourceType: ShareResourceType,
  actor: AuthUser,
  resourceId: string,
  userId: string,
  permission: 'editor' | 'viewer',
) {
  const resource: Resource = resourceType === 'document'
    ? (await getDocumentFor(actor, resourceId, 'own')).document
    : resourceType === 'spreadsheet'
      ? (await getSpreadsheetFor(actor, resourceId, 'own')).spreadsheet
      : (await getNoteFor(actor, resourceId, 'own')).note
  const existing = resource.shares.find((share: any) => String(share.userId) === userId)
  if (!existing) throw notFound('The share was not found.')

  let updated: Resource | null
  if (resourceType === 'document') {
    await Document.updateOne({ _id: resourceId, 'shares.userId': userId }, { $set: { 'shares.$.permission': permission } })
    collaborationEvents.emit('permissionChanged', { documentId: resourceId, userId })
    updated = await Document.findById(resourceId).lean()
  } else if (resourceType === 'spreadsheet') {
    await Spreadsheet.updateOne({ _id: resourceId, 'shares.userId': userId }, { $set: { 'shares.$.permission': permission } })
    updated = await Spreadsheet.findById(resourceId).lean()
  } else {
    await Note.updateOne({ _id: resourceId, 'shares.userId': userId }, { $set: { 'shares.$.permission': permission } })
    updated = await Note.findById(resourceId).lean()
  }
  return (await serializeShares(updated!)).find((value: any) => value.user.id === userId)
}

export async function removeResourceShare(
  resourceType: ShareResourceType,
  actor: AuthUser,
  resourceId: string,
  userId: string,
) {
  const resource: Resource = resourceType === 'document'
    ? (await getDocumentFor(actor, resourceId, 'own')).document
    : resourceType === 'spreadsheet'
      ? (await getSpreadsheetFor(actor, resourceId, 'own')).spreadsheet
      : (await getNoteFor(actor, resourceId, 'own')).note
  if (String(resource.ownerId) === userId) throw forbidden('The owner cannot be removed.')
  if (resourceType === 'document') {
    await Document.updateOne({ _id: resourceId }, { $pull: { shares: { userId } } })
    collaborationEvents.emit('permissionChanged', { documentId: resourceId, userId })
  } else if (resourceType === 'spreadsheet') {
    await Spreadsheet.updateOne({ _id: resourceId }, { $pull: { shares: { userId } } })
  } else {
    await Note.updateOne({ _id: resourceId }, { $pull: { shares: { userId } } })
  }
}
