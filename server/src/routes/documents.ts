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
  listDocumentShares,
  listDocuments,
  removeDocumentShare,
  restoreDocument,
  starDocument,
  trashDocument,
  updateDocument,
  updateDocumentShare,
} from '../services/documents.service.js'

const documentParam = z.object({ documentId: objectIdSchema })
const shareParam = z.object({ documentId: objectIdSchema, userId: objectIdSchema })

const listDocumentsQuerySchema = paginationSchema.extend({
  search: z.string().max(200).optional(),
  view: z.enum(['active', 'trash']).default('active'),
  starred: z.enum(['true', 'false']).optional(),
  sort: z.enum(['title', 'createdAt', 'updatedAt', 'lastOpenedAt']).default('updatedAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
})

const createDocumentBodySchema = z.object({
  title: z.string().trim().min(1).max(150).optional(),
  pageSize: pageSizeSchema.optional(),
}).strict()

const updateDocumentBodySchema = z.object({
  title: z.string().trim().min(1).max(150).optional(),
  pageSize: pageSizeSchema.optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one field is required')

export const documentRoutes = new Hono<AppBindings>()

documentRoutes.get('/', async (c) => {
  const user = c.get('user')!
  const q = query(c, listDocumentsQuerySchema)
  return c.json(await listDocuments(user, q))
})

documentRoutes.post('/', async (c) => {
  const user = c.get('user')!
  if (user.role === 'viewer') throw new AppError('FORBIDDEN', 'Viewers cannot create documents.')
  const input = await body(c, createDocumentBodySchema)
  const { document, etag } = await createDocument(user, input)
  c.header('ETag', etag)
  return c.json({ document }, 201)
})

documentRoutes.get('/:documentId', async (c) => {
  const user = c.get('user')!
  const { documentId } = params(c, documentParam)
  const { document, etag } = await getDocument(user, documentId)
  c.header('ETag', etag)
  return c.json({ document })
})

documentRoutes.patch('/:documentId', async (c) => {
  const user = c.get('user')!
  const { documentId } = params(c, documentParam)
  const input = await body(c, updateDocumentBodySchema)
  const { document, etag } = await updateDocument(user, documentId, input, c.req.header('if-match'))
  c.header('ETag', etag)
  return c.json({ document })
})

documentRoutes.post('/:documentId/duplicate', async (c) => {
  await emptyBody(c)
  const user = c.get('user')!
  if (user.role === 'viewer') throw new AppError('FORBIDDEN', 'Viewers cannot create documents.')
  const { documentId } = params(c, documentParam)
  return c.json({ document: await duplicateDocument(user, documentId) }, 201)
})

documentRoutes.post('/:documentId/star', async (c) => {
  const user = c.get('user')!
  const { documentId } = params(c, documentParam)
  const { starred } = await body(c, z.object({ starred: z.boolean() }).strict())
  return c.json(await starDocument(user, documentId, starred))
})

documentRoutes.delete('/:documentId', async (c) => {
  const user = c.get('user')!
  const { documentId } = params(c, documentParam)
  await trashDocument(user, documentId)
  return c.body(null, 204)
})

documentRoutes.post('/:documentId/restore', async (c) => {
  await emptyBody(c)
  const user = c.get('user')!
  const { documentId } = params(c, documentParam)
  return c.json({ document: await restoreDocument(user, documentId) })
})

documentRoutes.get('/:documentId/shares', async (c) => {
  const user = c.get('user')!
  const { documentId } = params(c, documentParam)
  return c.json({ items: await listDocumentShares(user, documentId) })
})

documentRoutes.post('/:documentId/shares', async (c) => {
  const user = c.get('user')!
  const { documentId } = params(c, documentParam)
  const input = await body(c, z.object({ userId: objectIdSchema, permission: sharePermissionSchema }).strict())
  return c.json({ share: await addDocumentShare(user, documentId, input.userId, input.permission) }, 201)
})

documentRoutes.patch('/:documentId/shares/:userId', async (c) => {
  const user = c.get('user')!
  const { documentId, userId } = params(c, shareParam)
  const { permission } = await body(c, z.object({ permission: sharePermissionSchema }).strict())
  return c.json({ share: await updateDocumentShare(user, documentId, userId, permission) })
})

documentRoutes.delete('/:documentId/shares/:userId', async (c) => {
  const user = c.get('user')!
  const { documentId, userId } = params(c, shareParam)
  await removeDocumentShare(user, documentId, userId)
  return c.body(null, 204)
})
