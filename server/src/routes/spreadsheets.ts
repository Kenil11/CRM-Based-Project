import { Hono } from 'hono'
import { z } from 'zod'
import { AppError } from '../core/errors.js'
import { objectIdSchema, paginationSchema, sharePermissionSchema } from '../core/schemas.js'
import type { AppBindings } from '../core/types.js'
import { body, emptyBody, params, query } from '../core/validation.js'
import {
  addSpreadsheetShare,
  createSpreadsheet,
  duplicateSpreadsheet,
  exportSpreadsheetCsv,
  getSpreadsheet,
  listSpreadsheetShares,
  listSpreadsheets,
  removeSpreadsheetShare,
  restoreSpreadsheet,
  starSpreadsheet,
  trashSpreadsheet,
  updateSpreadsheet,
  updateSpreadsheetShare,
} from '../services/spreadsheets.service.js'

const sheetParam = z.object({ sheetId: objectIdSchema })
const shareParam = z.object({ sheetId: objectIdSchema, userId: objectIdSchema })

const cellSchema = z.object({
  raw: z.string().max(2000),
  bold: z.boolean().optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
  format: z.enum(['auto', 'number', 'currency', 'percent']).optional(),
}).strict()

const listSheetsQuerySchema = paginationSchema.extend({
  view: z.enum(['active', 'trash']).default('active'),
  starred: z.enum(['true', 'false']).optional(),
  search: z.string().max(200).optional(),
  sort: z.enum(['updatedAt', 'createdAt', 'title']).default('updatedAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
})

const createSheetBodySchema = z.object({
  title: z.string().trim().min(1).max(150).optional(),
  columns: z.number().int().min(1).max(26).optional(),
  rows: z.number().int().min(1).max(200).optional(),
  cells: z.record(z.string(), cellSchema).optional(),
}).strict()

const updateSheetBodySchema = z.object({
  revision: z.number().int().min(0),
  title: z.string().trim().min(1).max(150).optional(),
  columns: z.number().int().min(1).max(26).optional(),
  rows: z.number().int().min(1).max(200).optional(),
  cells: z.record(z.string(), cellSchema).optional(),
}).strict().refine(
  (value) => value.title !== undefined || value.columns !== undefined || value.rows !== undefined || value.cells !== undefined,
  'At least one editable field is required',
)

export const spreadsheetRoutes = new Hono<AppBindings>()

spreadsheetRoutes.get('/', async (c) => {
  const user = c.get('user')!
  const q = query(c, listSheetsQuerySchema)
  return c.json(await listSpreadsheets(user, q))
})

spreadsheetRoutes.post('/', async (c) => {
  const user = c.get('user')!
  if (user.role === 'viewer') throw new AppError('FORBIDDEN', 'Viewers cannot create spreadsheets.')
  const input = await body(c, createSheetBodySchema)
  return c.json({ spreadsheet: await createSpreadsheet(user, input) }, 201)
})

spreadsheetRoutes.get('/:sheetId', async (c) => {
  const user = c.get('user')!
  const { sheetId } = params(c, sheetParam)
  return c.json({ spreadsheet: await getSpreadsheet(user, sheetId) })
})

spreadsheetRoutes.patch('/:sheetId', async (c) => {
  const user = c.get('user')!
  const { sheetId } = params(c, sheetParam)
  const input = await body(c, updateSheetBodySchema)
  return c.json({ spreadsheet: await updateSpreadsheet(user, sheetId, input) })
})

spreadsheetRoutes.post('/:sheetId/duplicate', async (c) => {
  await emptyBody(c)
  const user = c.get('user')!
  const { sheetId } = params(c, sheetParam)
  return c.json({ spreadsheet: await duplicateSpreadsheet(user, sheetId) }, 201)
})

spreadsheetRoutes.post('/:sheetId/star', async (c) => {
  await emptyBody(c)
  const user = c.get('user')!
  const { sheetId } = params(c, sheetParam)
  return c.json(await starSpreadsheet(user, sheetId, true))
})

spreadsheetRoutes.delete('/:sheetId/star', async (c) => {
  const user = c.get('user')!
  const { sheetId } = params(c, sheetParam)
  return c.json(await starSpreadsheet(user, sheetId, false))
})

spreadsheetRoutes.delete('/:sheetId', async (c) => {
  const user = c.get('user')!
  const { sheetId } = params(c, sheetParam)
  await trashSpreadsheet(user, sheetId)
  return c.body(null, 204)
})

spreadsheetRoutes.post('/:sheetId/restore', async (c) => {
  await emptyBody(c)
  const user = c.get('user')!
  const { sheetId } = params(c, sheetParam)
  return c.json({ spreadsheet: await restoreSpreadsheet(user, sheetId) })
})

spreadsheetRoutes.get('/:sheetId/export', async (c) => {
  const user = c.get('user')!
  const { sheetId } = params(c, sheetParam)
  const { format } = query(c, z.object({ format: z.enum(['csv']).default('csv') }))
  if (format !== 'csv') throw new AppError('VALIDATION_ERROR', 'Unsupported export format.')
  const result = await exportSpreadsheetCsv(user, sheetId)
  c.header('Content-Type', result.contentType)
  c.header('Content-Disposition', result.contentDisposition)
  return c.body(new Uint8Array(result.output))
})

spreadsheetRoutes.get('/:sheetId/shares', async (c) => {
  const user = c.get('user')!
  const { sheetId } = params(c, sheetParam)
  return c.json({ items: await listSpreadsheetShares(user, sheetId) })
})

spreadsheetRoutes.post('/:sheetId/shares', async (c) => {
  const user = c.get('user')!
  const { sheetId } = params(c, sheetParam)
  const input = await body(c, z.object({ userId: objectIdSchema, permission: sharePermissionSchema }).strict())
  return c.json({ share: await addSpreadsheetShare(user, sheetId, input.userId, input.permission) }, 201)
})

spreadsheetRoutes.patch('/:sheetId/shares/:userId', async (c) => {
  const user = c.get('user')!
  const { sheetId, userId } = params(c, shareParam)
  const { permission } = await body(c, z.object({ permission: sharePermissionSchema }).strict())
  return c.json({ share: await updateSpreadsheetShare(user, sheetId, userId, permission) })
})

spreadsheetRoutes.delete('/:sheetId/shares/:userId', async (c) => {
  const user = c.get('user')!
  const { sheetId, userId } = params(c, shareParam)
  await removeSpreadsheetShare(user, sheetId, userId)
  return c.body(null, 204)
})
