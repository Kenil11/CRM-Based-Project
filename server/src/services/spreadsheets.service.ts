import { AppError } from '../core/errors.js'
import { decodeObjectIdCursor, encodeCursor } from '../core/pagination.js'
import { escapeRegex } from '../core/schemas.js'
import type { AuthUser } from '../core/types.js'
import { Spreadsheet, type SpreadsheetCell } from '../models/spreadsheet.js'
import {
  accessibleFilter,
  createResourceShare,
  getSpreadsheetFor,
  listResourceShares,
  removeResourceShare,
  serializeSpreadsheet,
  serializeSpreadsheets,
  updateResourceShare,
} from './resources.js'
import { parseCellRef, spreadsheetToCsv } from './spreadsheet-formula.js'

export interface ListSpreadsheetsInput {
  limit: number
  cursor?: string
  view: 'active' | 'trash'
  starred?: 'true' | 'false'
  search?: string
  sort: 'updatedAt' | 'createdAt' | 'title'
  order: 'asc' | 'desc'
}

function sanitizeCells(input: Record<string, SpreadsheetCell>) {
  const cleaned: Record<string, SpreadsheetCell> = {}
  const entries = Object.entries(input)
  if (entries.length > 5000) throw new AppError('VALIDATION_ERROR', 'Spreadsheet exceeds maximum cell count (5000).')
  for (const [key, cell] of entries) {
    const normalized = key.toUpperCase()
    if (!parseCellRef(normalized)) continue
    const raw = String(cell.raw ?? '').slice(0, 2000)
    if (!raw && !cell.bold && !cell.align && (!cell.format || cell.format === 'auto')) continue
    cleaned[normalized] = {
      raw,
      ...(cell.bold ? { bold: true } : {}),
      ...(cell.align && cell.align !== 'left' ? { align: cell.align } : {}),
      ...(cell.format && cell.format !== 'auto' ? { format: cell.format } : {}),
    }
  }
  return cleaned
}

export async function listSpreadsheets(user: AuthUser, q: ListSpreadsheetsInput) {
  const signature = `spreadsheets:${q.view}:${q.starred ?? ''}:${q.sort}:${q.order}:${q.search ?? ''}`
  const decoded = decodeObjectIdCursor(q.cursor, signature)

  const filter: Record<string, any> = {
    ...accessibleFilter(user),
    deletedAt: q.view === 'trash' ? { $ne: null } : null,
  }
  if (q.starred === 'true') filter.starredBy = user.id
  if (q.starred === 'false') filter.starredBy = { $ne: user.id }
  if (q.search) {
    filter.title = { $regex: escapeRegex(q.search), $options: 'i' }
  }

  const dir = q.order === 'asc' ? 1 : -1
  if (decoded) filter._id = dir === 1 ? { $gt: decoded.id } : { $lt: decoded.id }

  const rows = await Spreadsheet.find(filter).sort({ [q.sort]: dir, _id: dir }).limit(q.limit + 1).lean()
  const visible = rows.slice(0, q.limit)
  const hasNextPage = rows.length > q.limit

  return {
    items: await serializeSpreadsheets(visible, user, false),
    pageInfo: {
      hasNextPage,
      nextCursor: hasNextPage && visible.length
        ? encodeCursor({ id: String(visible.at(-1)!._id), signature })
        : null,
    },
  }
}

export async function createSpreadsheet(
  user: AuthUser,
  input: { title?: string; columns?: number; rows?: number; cells?: Record<string, SpreadsheetCell> },
) {
  if (user.role === 'viewer') throw new AppError('FORBIDDEN', 'Viewers cannot create spreadsheets.')
  const sheet = await Spreadsheet.create({
    title: input.title || 'Untitled spreadsheet',
    ownerId: user.id,
    columns: input.columns ?? 12,
    rows: input.rows ?? 30,
    cells: input.cells ? sanitizeCells(input.cells) : {},
  })
  return serializeSpreadsheet(sheet.toObject(), user, true)
}

export async function getSpreadsheet(user: AuthUser, sheetId: string) {
  const { spreadsheet } = await getSpreadsheetFor(user, sheetId, 'read', true)
  return serializeSpreadsheet(spreadsheet, user, true)
}

export async function updateSpreadsheet(
  user: AuthUser,
  sheetId: string,
  input: { revision: number; title?: string; columns?: number; rows?: number; cells?: Record<string, SpreadsheetCell> },
) {
  const { spreadsheet } = await getSpreadsheetFor(user, sheetId, 'edit')
  if (input.revision !== spreadsheet.revision) {
    throw new AppError('CONFLICT', 'The spreadsheet changed elsewhere.', {
      current: await serializeSpreadsheet(spreadsheet, user, true),
    })
  }
  const update: Record<string, unknown> = {}
  if (input.title !== undefined) update.title = input.title
  if (input.columns !== undefined) update.columns = input.columns
  if (input.rows !== undefined) update.rows = input.rows
  if (input.cells !== undefined) update.cells = sanitizeCells(input.cells)

  const updated = await Spreadsheet.findOneAndUpdate(
    { _id: sheetId, revision: input.revision, deletedAt: null },
    { $set: update, $inc: { revision: 1 } },
    { new: true },
  ).lean()

  if (!updated) {
    const latest = await Spreadsheet.findById(sheetId).lean()
    throw new AppError('CONFLICT', 'The spreadsheet changed elsewhere.', {
      current: latest ? await serializeSpreadsheet(latest, user, true) : undefined,
    })
  }
  return serializeSpreadsheet(updated, user, true)
}

export async function duplicateSpreadsheet(user: AuthUser, sheetId: string) {
  if (user.role === 'viewer') throw new AppError('FORBIDDEN', 'Viewers cannot create spreadsheets.')
  const { spreadsheet } = await getSpreadsheetFor(user, sheetId)
  const copy = await Spreadsheet.create({
    title: `Copy of ${spreadsheet.title}`.slice(0, 150),
    ownerId: user.id,
    columns: spreadsheet.columns,
    rows: spreadsheet.rows,
    cells: spreadsheet.cells || {},
  })
  return serializeSpreadsheet(copy.toObject(), user, true)
}

export async function starSpreadsheet(user: AuthUser, sheetId: string, starred: boolean) {
  await getSpreadsheetFor(user, sheetId)
  await Spreadsheet.updateOne(
    { _id: sheetId },
    starred ? { $addToSet: { starredBy: user.id } } : { $pull: { starredBy: user.id } },
  )
  return { isStarred: starred }
}

export async function trashSpreadsheet(user: AuthUser, sheetId: string) {
  const { spreadsheet } = await getSpreadsheetFor(user, sheetId, 'own', true)
  if (!spreadsheet.deletedAt) {
    await Spreadsheet.updateOne({ _id: sheetId }, { $set: { deletedAt: new Date(), deletedBy: user.id } })
  }
}

export async function restoreSpreadsheet(user: AuthUser, sheetId: string) {
  const { spreadsheet } = await getSpreadsheetFor(user, sheetId, 'own', true)
  const restored = await Spreadsheet.findByIdAndUpdate(
    sheetId,
    { $set: { deletedAt: null, deletedBy: null }, ...(spreadsheet.deletedAt ? { $inc: { revision: 1 } } : {}) },
    { new: true },
  ).lean()
  return serializeSpreadsheet(restored!, user, true)
}

export async function exportSpreadsheetCsv(user: AuthUser, sheetId: string) {
  const { spreadsheet } = await getSpreadsheetFor(user, sheetId)
  const csv = spreadsheetToCsv(spreadsheet.cells || {})
  const sanitizedTitle = spreadsheet.title.replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_').trim().slice(0, 120) || 'spreadsheet'
  return {
    output: Buffer.from(csv, 'utf8'),
    contentType: 'text/csv; charset=utf-8',
    contentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(sanitizedTitle)}.csv`,
  }
}

export function listSpreadsheetShares(user: AuthUser, sheetId: string) {
  return listResourceShares('spreadsheet', user, sheetId)
}

export function addSpreadsheetShare(user: AuthUser, sheetId: string, targetUserId: string, permission: 'editor' | 'viewer') {
  return createResourceShare('spreadsheet', user, sheetId, targetUserId, permission)
}

export function updateSpreadsheetShare(user: AuthUser, sheetId: string, targetUserId: string, permission: 'editor' | 'viewer') {
  return updateResourceShare('spreadsheet', user, sheetId, targetUserId, permission)
}

export function removeSpreadsheetShare(user: AuthUser, sheetId: string, targetUserId: string) {
  return removeResourceShare('spreadsheet', user, sheetId, targetUserId)
}
