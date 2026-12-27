import { notFound } from '../core/errors.js'
import { decodeCursor, decodeObjectIdCursor, encodeCursor } from '../core/pagination.js'
import { escapeRegex } from '../core/schemas.js'
import type { AuthUser } from '../core/types.js'
import { Document } from '../models/document.js'
import { DocumentActivity } from '../models/document-activity.js'
import { Note } from '../models/note.js'
import { Notification } from '../models/notification.js'
import { Spreadsheet } from '../models/spreadsheet.js'
import { searchEvents } from './calendar.service.js'
import { accessibleFilter, serializeDocuments, serializeNotes, serializeSpreadsheets, usersById } from './resources.js'

export async function getDashboardData(user: AuthUser) {
  const activities = await DocumentActivity.find({ userId: user.id }).sort({ lastOpenedAt: -1 }).limit(16).lean()
  const docs = await Document.find({
    _id: { $in: activities.map((activity) => activity.documentId) },
    ...accessibleFilter(user),
    deletedAt: null,
  }).lean()
  const docMap = new Map(docs.map((doc) => [String(doc._id), doc]))
  const orderedDocs = activities.flatMap((activity) => docMap.get(String(activity.documentId)) || []).slice(0, 8)
  const activityOverride = new Map(activities.map((activity) => [String(activity.documentId), activity.lastOpenedAt]))

  const [notes, sheets, whiteboards] = await Promise.all([
    Note.find({ ...accessibleFilter(user), deletedAt: null, isPinned: true })
      .sort({ rank: 1 })
      .limit(8)
      .lean(),
    Spreadsheet.find({ ...accessibleFilter(user), deletedAt: null })
      .sort({ updatedAt: -1 })
      .limit(4)
      .lean(),
    Document.find({ ...accessibleFilter(user), kind: 'whiteboard', deletedAt: null })
      .sort({ updatedAt: -1 })
      .limit(4)
      .lean(),
  ])

  const [recentDocuments, pinnedNotes, recentSpreadsheets, recentWhiteboards] = await Promise.all([
    serializeDocuments(orderedDocs.filter((doc) => doc.kind !== 'whiteboard'), user, false, activityOverride),
    serializeNotes(notes, user, false),
    serializeSpreadsheets(sheets, user, false),
    serializeDocuments(whiteboards, user, false),
  ])

  return {
    recentDocuments,
    pinnedNotes,
    recentSpreadsheets,
    recentWhiteboards,
    permissions: { canCreate: user.role !== 'viewer' },
  }
}

export async function searchWorkspace(
  user: AuthUser,
  q: { q: string; types: string; limit: number; cursor?: string },
) {
  const signature = `search:${q.q}:${q.types}`
  const decoded = decodeCursor(q.cursor, signature)
  const offset = decoded?.offset ?? 0
  const types = q.types.split(',').map((t) => t.trim()).filter(Boolean)
  const pattern = escapeRegex(q.q)
  const regex = { $regex: pattern, $options: 'i' }

  const items: Array<Record<string, unknown>> = []
  const maxFetch = offset + q.limit + 1

  if (types.includes('document')) {
    const rows = await Document.find({
      ...accessibleFilter(user),
      kind: { $ne: 'whiteboard' },
      deletedAt: null,
      $or: [{ title: regex }, { contentText: regex }],
    })
      .sort({ updatedAt: -1, _id: -1 })
      .limit(maxFetch)
      .lean()
    items.push(...rows.map((doc) => ({
      type: 'document',
      id: String(doc._id),
      title: doc.title,
      excerpt: String(doc.contentText || '').slice(0, 240),
      updatedAt: doc.updatedAt.toISOString(),
    })))
  }

  if (types.includes('whiteboard')) {
    const rows = await Document.find({
      ...accessibleFilter(user),
      kind: 'whiteboard',
      deletedAt: null,
      $or: [{ title: regex }, { contentText: regex }],
    })
      .sort({ updatedAt: -1, _id: -1 })
      .limit(maxFetch)
      .lean()
    items.push(...rows.map((doc) => ({
      type: 'whiteboard',
      id: String(doc._id),
      title: doc.title,
      excerpt: String(doc.contentText || 'Multi-page digital ink notebook').slice(0, 240),
      updatedAt: doc.updatedAt.toISOString(),
    })))
  }

  if (types.includes('note')) {
    const rows = await Note.find({
      ...accessibleFilter(user),
      deletedAt: null,
      plainText: regex,
    })
      .sort({ updatedAt: -1, _id: -1 })
      .limit(maxFetch)
      .lean()
    items.push(...rows.map((note) => ({
      type: 'note',
      id: String(note._id),
      excerpt: String(note.plainText).slice(0, 240),
      color: note.color,
      updatedAt: note.updatedAt.toISOString(),
    })))
  }

  if (types.includes('spreadsheet')) {
    const rows = await Spreadsheet.find({
      ...accessibleFilter(user),
      deletedAt: null,
      title: regex,
    })
      .sort({ updatedAt: -1, _id: -1 })
      .limit(maxFetch)
      .lean()
    items.push(...rows.map((sheet) => ({
      type: 'spreadsheet',
      id: String(sheet._id),
      title: sheet.title,
      excerpt: `${sheet.rows} × ${sheet.columns} grid`,
      updatedAt: sheet.updatedAt.toISOString(),
    })))
  }

  if (types.includes('event')) items.push(...await searchEvents(user, q.q, maxFetch))

  items.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
  const visible = items.slice(offset, offset + q.limit)
  const hasNextPage = items.length > offset + q.limit
  const last = visible.at(-1)
  return {
    items: visible,
    pageInfo: {
      hasNextPage,
      nextCursor: hasNextPage && last ? encodeCursor({ id: String(last.id), offset: offset + q.limit, signature }) : null,
    },
  }
}

function formatNotification(
  value: Record<string, any>,
  actorMap: Map<string, ReturnType<typeof import('../core/auth.js').safeUser>>,
) {
  return {
    id: String(value._id),
    type: value.type,
    actor: actorMap.get(String(value.actorId)) ?? null,
    resource: {
      type: value.resourceType,
      id: String(value.resourceId),
      title: value.payload?.title ?? null,
    },
    commentThreadId: value.commentThreadId ? String(value.commentThreadId) : null,
    readAt: value.readAt?.toISOString() ?? null,
    createdAt: value.createdAt.toISOString(),
  }
}

export async function listNotifications(
  user: AuthUser,
  q: { limit: number; cursor?: string; unreadOnly: 'true' | 'false' },
) {
  const signature = `notifications:${q.unreadOnly}`
  const decoded = decodeObjectIdCursor(q.cursor, signature)
  const filter: Record<string, any> = { userId: user.id }
  if (q.unreadOnly === 'true') filter.readAt = null
  if (decoded) filter._id = { $lt: decoded.id }

  const [rows, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 }).limit(q.limit + 1).lean(),
    Notification.countDocuments({ userId: user.id, readAt: null }),
  ])

  const visible = rows.slice(0, q.limit)
  const hasNextPage = rows.length > q.limit
  const actorMap = await usersById(visible.map((row) => row.actorId))

  return {
    items: visible.map((row) => formatNotification(row, actorMap)),
    pageInfo: {
      hasNextPage,
      nextCursor: hasNextPage && visible.length
        ? encodeCursor({ id: String(visible.at(-1)!._id), signature })
        : null,
    },
    unreadCount,
  }
}

export async function markNotificationRead(user: AuthUser, id: string, read: boolean) {
  const notification = await Notification.findOneAndUpdate(
    { _id: id, userId: user.id },
    { $set: { readAt: read ? new Date() : null } },
    { new: true },
  ).lean()
  if (!notification) throw notFound('The notification was not found.')
  const [actorMap, unreadCount] = await Promise.all([
    usersById([notification.actorId]),
    Notification.countDocuments({ userId: user.id, readAt: null }),
  ])
  return {
    notification: formatNotification(notification, actorMap),
    unreadCount,
  }
}

export async function markAllNotificationsRead(user: AuthUser) {
  await Notification.updateMany({ userId: user.id, readAt: null }, { $set: { readAt: new Date() } })
  return { unreadCount: 0 }
}
