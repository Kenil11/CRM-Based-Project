import { AppError, notFound } from '../core/errors.js'
import { decodeCursor, encodeCursor } from '../core/pagination.js'
import {
  deriveNoteContent,
  emptyTiptapDocument,
  escapeRegex,
  noteColorSchema,
  sanitizeNoteContent,
} from '../core/schemas.js'
import type { AuthUser } from '../core/types.js'
import { Note, type NoteColor } from '../models/note.js'
import {
  accessibleFilter,
  createResourceShare,
  getNoteFor,
  listResourceShares,
  removeResourceShare,
  serializeNote,
  serializeNotes,
  updateResourceShare,
} from './resources.js'

const RANK_STEP = 1024
const formatRank = (value: number) => String(Math.max(1, Math.trunc(value))).padStart(16, '0')

async function nextGroupRank(user: AuthUser, isPinned: boolean) {
  const last = await Note.findOne({ ...accessibleFilter(user), deletedAt: null, isPinned })
    .sort({ rank: -1, _id: -1 })
    .lean()
  const lastRank = last ? Number(last.rank) : 0
  return formatRank((Number.isFinite(lastRank) ? lastRank : 0) + RANK_STEP)
}

export interface ListNotesInput {
  limit: number
  cursor?: string
  search?: string
  colors?: string
  pinned?: 'true' | 'false'
  view: 'active' | 'trash'
  sort: 'board' | 'updatedAt' | 'createdAt'
  order: 'asc' | 'desc'
}

export async function listNotes(user: AuthUser, q: ListNotesInput) {
  const signature = `notes:${q.view}:${q.colors ?? ''}:${q.pinned ?? ''}:${q.sort}:${q.order}:${q.search ?? ''}`
  const decoded = decodeCursor(q.cursor, signature)
  const offset = decoded?.offset ?? 0

  const filter: Record<string, any> = {
    ...accessibleFilter(user),
    deletedAt: q.view === 'trash' ? { $ne: null } : null,
  }
  if (q.search) {
    filter.plainText = { $regex: escapeRegex(q.search), $options: 'i' }
  }
  if (q.colors) {
    const parsedColors = q.colors.split(',').filter(Boolean).map((color) => noteColorSchema.parse(color))
    if (parsedColors.length) filter.color = { $in: parsedColors }
  }
  if (q.pinned) filter.isPinned = q.pinned === 'true'

  const dir = q.order === 'asc' ? 1 : -1
  const sort: Record<string, 1 | -1> = q.sort === 'board'
    ? { isPinned: -1, rank: 1, _id: 1 }
    : { [q.sort]: dir, _id: dir }

  const rows = await Note.find(filter).sort(sort).skip(offset).limit(q.limit + 1).lean()
  const visible = rows.slice(0, q.limit)
  const hasNextPage = rows.length > q.limit

  return {
    items: await serializeNotes(visible, user),
    pageInfo: {
      hasNextPage,
      nextCursor: hasNextPage && visible.length
        ? encodeCursor({ id: String(visible.at(-1)!._id), offset: offset + q.limit, signature })
        : null,
    },
  }
}

export async function createNote(
  user: AuthUser,
  input: { content?: Record<string, unknown>; color?: NoteColor; isPinned?: boolean },
) {
  if (user.role === 'viewer') throw new AppError('FORBIDDEN', 'Viewers cannot create notes.')
  const content = sanitizeNoteContent(input.content || emptyTiptapDocument)
  const derived = deriveNoteContent(content)
  const isPinned = input.isPinned || false
  const rank = await nextGroupRank(user, isPinned)
  const note = await Note.create({
    ownerId: user.id,
    content,
    ...derived,
    color: input.color || 'yellow',
    isPinned,
    rank,
  })
  return serializeNote(note.toObject(), user, true)
}

export async function getNote(user: AuthUser, noteId: string) {
  const { note } = await getNoteFor(user, noteId, 'read', true)
  return serializeNote(note, user, true)
}

export async function updateNote(
  user: AuthUser,
  noteId: string,
  input: { revision: number; content?: Record<string, unknown>; color?: NoteColor; isPinned?: boolean },
) {
  const { note } = await getNoteFor(user, noteId, 'edit')
  if (input.revision !== note.revision) {
    throw new AppError('CONFLICT', 'The note changed elsewhere.', {
      current: await serializeNote(note, user, true),
    })
  }
  const { revision, ...changes } = input
  const update: Record<string, unknown> = { ...changes }
  if (changes.content) {
    const clean = sanitizeNoteContent(changes.content)
    update.content = clean
    Object.assign(update, deriveNoteContent(clean))
  }
  if (typeof changes.isPinned === 'boolean' && changes.isPinned !== note.isPinned) {
    update.rank = await nextGroupRank(user, changes.isPinned)
  }

  const updated = await Note.findOneAndUpdate(
    { _id: noteId, revision },
    { $set: update, $inc: { revision: 1 } },
    { new: true },
  ).lean()

  if (!updated) {
    const fresh = await Note.findById(noteId).lean()
    throw new AppError('CONFLICT', 'The note changed elsewhere.', {
      current: fresh ? await serializeNote(fresh, user, true) : undefined,
    })
  }
  return serializeNote(updated, user, true)
}

export async function reorderNote(
  user: AuthUser,
  input: { noteId: string; revision: number; isPinned: boolean; beforeId: string | null; afterId: string | null },
) {
  if (user.role === 'viewer') throw new AppError('FORBIDDEN', 'Viewers cannot reorder notes.')
  const { note } = await getNoteFor(user, input.noteId, 'edit')
  if (note.revision !== input.revision) {
    throw new AppError('CONFLICT', 'The note changed elsewhere.', {
      current: await serializeNote(note, user, true),
    })
  }

  if (input.beforeId === input.noteId || input.afterId === input.noteId) {
    throw new AppError('VALIDATION_ERROR', 'A note cannot reference itself as a neighbor.')
  }

  const groupFilter = {
    ...accessibleFilter(user),
    deletedAt: null,
    isPinned: input.isPinned,
  }
  const groupPeers = await Note.find({ ...groupFilter, _id: { $ne: input.noteId } })
    .sort({ rank: 1, _id: 1 })
    .lean()

  if (groupPeers.length > 0 && !input.beforeId && !input.afterId) {
    throw new AppError('VALIDATION_ERROR', 'A neighboring note is required.')
  }

  const after = input.afterId ? (await getNoteFor(user, input.afterId, 'read')).note : null
  const before = input.beforeId ? (await getNoteFor(user, input.beforeId, 'read')).note : null

  if ((before && before.isPinned !== input.isPinned) || (after && after.isPinned !== input.isPinned)) {
    throw new AppError('VALIDATION_ERROR', 'Reorder neighbors must be in the target pin group.')
  }

  let rankNum: number | null = null
  let rebalanced = false

  if (groupPeers.length === 0) {
    rankNum = RANK_STEP
  } else if (after && before) {
    const left = Number(after.rank)
    const right = Number(before.rank)
    const mid = Math.floor((left + right) / 2)
    if (Number.isFinite(left) && Number.isFinite(right) && left < mid && mid < right) {
      rankNum = mid
    }
  } else if (!after && before) {
    const right = Number(before.rank)
    const mid = Math.floor(right / 2)
    if (Number.isFinite(right) && mid > 0 && mid < right) {
      rankNum = mid
    }
  } else if (after && !before) {
    const left = Number(after.rank)
    if (Number.isFinite(left)) {
      rankNum = left + RANK_STEP
    }
  }

  if (rankNum === null) {
    rebalanced = true
    const orderedIds = groupPeers.map((peer) => String(peer._id))
    let insertAt = orderedIds.length
    if (after) {
      const afterIndex = orderedIds.indexOf(String(after._id))
      insertAt = afterIndex >= 0 ? afterIndex + 1 : 0
    } else if (before) {
      const beforeIndex = orderedIds.indexOf(String(before._id))
      insertAt = beforeIndex >= 0 ? beforeIndex : 0
    }
    orderedIds.splice(insertAt, 0, input.noteId)

    await Promise.all(
      orderedIds.map((id, index) => {
        const nextRank = formatRank((index + 1) * RANK_STEP)
        if (id === input.noteId) {
          return Note.findOneAndUpdate(
            { _id: id, revision: input.revision },
            { $set: { rank: nextRank, isPinned: input.isPinned }, $inc: { revision: 1 } },
          )
        }
        return Note.updateOne({ _id: id }, { $set: { rank: nextRank } })
      }),
    )

    const updated = await Note.findById(input.noteId).lean()
    if (!updated) throw notFound('The note was not found.')
    return { note: await serializeNote(updated, user, true), rebalanced }
  }

  const updated = await Note.findOneAndUpdate(
    { _id: input.noteId, revision: input.revision },
    { $set: { rank: formatRank(rankNum), isPinned: input.isPinned }, $inc: { revision: 1 } },
    { new: true },
  ).lean()

  if (!updated) {
    const fresh = await Note.findById(input.noteId).lean()
    throw new AppError('CONFLICT', 'The note changed elsewhere.', {
      current: fresh ? await serializeNote(fresh, user, true) : undefined,
    })
  }
  return { note: await serializeNote(updated, user, true), rebalanced }
}

export async function trashNote(user: AuthUser, noteId: string) {
  const { note } = await getNoteFor(user, noteId, 'own', true)
  if (!note.deletedAt) {
    await Note.updateOne({ _id: noteId }, { $set: { deletedAt: new Date(), deletedBy: user.id }, $inc: { revision: 1 } })
  }
}

export async function restoreNote(user: AuthUser, noteId: string, revision?: number) {
  const { note } = await getNoteFor(user, noteId, 'own', true)
  if (!note.deletedAt) throw new AppError('CONFLICT', 'The note is not in trash.')
  if (revision !== undefined && revision !== note.revision) {
    throw new AppError('CONFLICT', 'The note changed elsewhere.', {
      current: await serializeNote(note, user, true),
    })
  }
  const updated = await Note.findByIdAndUpdate(
    noteId,
    { $set: { deletedAt: null, deletedBy: null }, $inc: { revision: 1 } },
    { new: true },
  ).lean()
  return serializeNote(updated!, user, true)
}

export const listNoteShares = (user: AuthUser, noteId: string) => listResourceShares('note', user, noteId)
export const addNoteShare = (user: AuthUser, noteId: string, targetUserId: string, permission: 'editor' | 'viewer') =>
  createResourceShare('note', user, noteId, targetUserId, permission)
export const updateNoteShare = (user: AuthUser, noteId: string, targetUserId: string, permission: 'editor' | 'viewer') =>
  updateResourceShare('note', user, noteId, targetUserId, permission)
export const removeNoteShare = (user: AuthUser, noteId: string, targetUserId: string) =>
  removeResourceShare('note', user, noteId, targetUserId)
