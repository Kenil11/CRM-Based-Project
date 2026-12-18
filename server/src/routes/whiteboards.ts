import { Hono } from 'hono'
import { z } from 'zod'
import { AppError } from '../core/errors.js'
import { objectIdSchema, pageSizeSchema, paginationSchema, sharePermissionSchema } from '../core/schemas.js'
import type { AppBindings } from '../core/types.js'
import { body, emptyBody, params, query } from '../core/validation.js'
import {
  addDocumentShare,
  createDocument,
  duplicateDocument,
  getDocument,
  listDocuments,
  listDocumentShares,
  removeDocumentShare,
  restoreDocument,
  starDocument,
  trashDocument,
  updateDocument,
  updateDocumentShare,
} from '../services/documents.service.js'
import {
  createNamedVersion,
  exportDocumentBinary,
  getVersionPreview,
  listVersions,
  restoreVersion,
} from '../services/versions.service.js'

const boardParam = z.object({ whiteboardId: objectIdSchema })
const shareParam = z.object({ whiteboardId: objectIdSchema, userId: objectIdSchema })
const versionParam = z.object({ whiteboardId: objectIdSchema, versionId: objectIdSchema })
const templateSchema = z.enum(['blank', 'lined', 'grid', 'dotted'])

const listQuerySchema = paginationSchema.extend({
  search: z.string().max(200).optional(),
  view: z.enum(['active', 'trash']).default('active'),
  starred: z.enum(['true', 'false']).optional(),
  sort: z.enum(['title', 'createdAt', 'updatedAt', 'lastOpenedAt']).default('updatedAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
})

const createBoardBodySchema = z.object({
  title: z.string().trim().min(1).max(150).optional(),
  pageSize: pageSizeSchema.optional(),
  template: templateSchema.optional(),
}).strict()

const updateBoardBodySchema = z.object({
  title: z.string().trim().min(1).max(150).optional(),
  pageSize: pageSizeSchema.optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one field is required')

export const whiteboardRoutes = new Hono<AppBindings>()

whiteboardRoutes.get('/', async (c) => {
  const user = c.get('user')!
  const q = query(c, listQuerySchema)
  return c.json(await listDocuments(user, { ...q, kind: 'whiteboard' }))
})

whiteboardRoutes.post('/', async (c) => {
  const user = c.get('user')!
  if (user.role === 'viewer') throw new AppError('FORBIDDEN', 'Viewers cannot create whiteboards.')
  const input = await body(c, createBoardBodySchema)
  const { document, etag } = await createDocument(user, { ...input, kind: 'whiteboard' })
  c.header('ETag', etag)
  return c.json({ document }, 201)
})

whiteboardRoutes.get('/:whiteboardId', async (c) => {
  const user = c.get('user')!
  const { whiteboardId } = params(c, boardParam)
  const { document, etag } = await getDocument(user, whiteboardId)
  c.header('ETag', etag)
  return c.json({ document })
})

whiteboardRoutes.patch('/:whiteboardId', async (c) => {
  const user = c.get('user')!
  const { whiteboardId } = params(c, boardParam)
  const input = await body(c, updateBoardBodySchema)
  const { document, etag } = await updateDocument(user, whiteboardId, input, c.req.header('if-match'))
  c.header('ETag', etag)
  return c.json({ document })
})

whiteboardRoutes.post('/:whiteboardId/duplicate', async (c) => {
  await emptyBody(c)
  const user = c.get('user')!
  if (user.role === 'viewer') throw new AppError('FORBIDDEN', 'Viewers cannot create whiteboards.')
  const { whiteboardId } = params(c, boardParam)
  return c.json({ document: await duplicateDocument(user, whiteboardId) }, 201)
})

whiteboardRoutes.post('/:whiteboardId/star', async (c) => {
  const user = c.get('user')!
  const { whiteboardId } = params(c, boardParam)
  const { starred } = await body(c, z.object({ starred: z.boolean() }).strict())
  return c.json(await starDocument(user, whiteboardId, starred))
})

whiteboardRoutes.delete('/:whiteboardId', async (c) => {
  const user = c.get('user')!
  const { whiteboardId } = params(c, boardParam)
  await trashDocument(user, whiteboardId)
  return c.body(null, 204)
})

whiteboardRoutes.post('/:whiteboardId/restore', async (c) => {
  await emptyBody(c)
  const user = c.get('user')!
  const { whiteboardId } = params(c, boardParam)
  return c.json({ document: await restoreDocument(user, whiteboardId) })
})

whiteboardRoutes.get('/:whiteboardId/export', async (c) => {
  const user = c.get('user')!
  const { whiteboardId } = params(c, boardParam)
  const { format } = query(c, z.object({ format: z.enum(['pdf']).default('pdf') }))
  const result = await exportDocumentBinary(user, whiteboardId, format)
  c.header('Content-Type', result.contentType)
  c.header('Content-Disposition', result.contentDisposition)
  return c.body(new Uint8Array(result.output))
})

whiteboardRoutes.get('/:whiteboardId/versions', async (c) => {
  const user = c.get('user')!
  const { whiteboardId } = params(c, boardParam)
  const page = query(c, paginationSchema)
  return c.json(await listVersions(user, whiteboardId, page))
})

whiteboardRoutes.post('/:whiteboardId/versions', async (c) => {
  const user = c.get('user')!
  const { whiteboardId } = params(c, boardParam)
  const { name } = await body(c, z.object({ name: z.string().trim().min(1).max(100) }).strict())
  return c.json({ version: await createNamedVersion(user, whiteboardId, name) }, 201)
})

whiteboardRoutes.get('/:whiteboardId/versions/:versionId', async (c) => {
  const user = c.get('user')!
  const { whiteboardId, versionId } = params(c, versionParam)
  return c.json(await getVersionPreview(user, whiteboardId, versionId))
})

whiteboardRoutes.post('/:whiteboardId/versions/:versionId/restore', async (c) => {
  await emptyBody(c)
  const user = c.get('user')!
  const { whiteboardId, versionId } = params(c, versionParam)
  return c.json(await restoreVersion(user, whiteboardId, versionId))
})

whiteboardRoutes.get('/:whiteboardId/shares', async (c) => {
  const user = c.get('user')!
  const { whiteboardId } = params(c, boardParam)
  return c.json({ items: await listDocumentShares(user, whiteboardId) })
})

whiteboardRoutes.post('/:whiteboardId/shares', async (c) => {
  const user = c.get('user')!
  const { whiteboardId } = params(c, boardParam)
  const input = await body(c, z.object({ userId: objectIdSchema, permission: sharePermissionSchema }).strict())
  return c.json({ share: await addDocumentShare(user, whiteboardId, input.userId, input.permission) }, 201)
})

whiteboardRoutes.patch('/:whiteboardId/shares/:userId', async (c) => {
  const user = c.get('user')!
  const { whiteboardId, userId } = params(c, shareParam)
  const { permission } = await body(c, z.object({ permission: sharePermissionSchema }).strict())
  return c.json({ share: await updateDocumentShare(user, whiteboardId, userId, permission) })
})

whiteboardRoutes.delete('/:whiteboardId/shares/:userId', async (c) => {
  const user = c.get('user')!
  const { whiteboardId, userId } = params(c, shareParam)
  await removeDocumentShare(user, whiteboardId, userId)
  return c.body(null, 204)
})
