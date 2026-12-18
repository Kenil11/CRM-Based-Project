import { Hono } from 'hono'
import { z } from 'zod'
import { AppError } from '../core/errors.js'
import {
  noteColorSchema,
  objectIdSchema,
  paginationSchema,
  sharePermissionSchema,
  tiptapDocumentSchema,
} from '../core/schemas.js'
import type { AppBindings } from '../core/types.js'
import { body, params, query } from '../core/validation.js'
import {
  addNoteShare,
  createNote,
  getNote,
  listNoteShares,
  listNotes,
  removeNoteShare,
  reorderNote,
  restoreNote,
  trashNote,
  updateNote,
  updateNoteShare,
} from '../services/notes.service.js'

const noteParam = z.object({ noteId: objectIdSchema })
const shareParam = z.object({ noteId: objectIdSchema, userId: objectIdSchema })

const listNotesQuerySchema = paginationSchema.extend({
  search: z.string().max(200).optional(),
  colors: z.string().optional(),
  pinned: z.enum(['true', 'false']).optional(),
  view: z.enum(['active', 'trash']).default('active'),
  sort: z.enum(['board', 'updatedAt', 'createdAt']).default('board'),
  order: z.enum(['asc', 'desc']).default('asc'),
})

const createNoteBodySchema = z.object({
  content: tiptapDocumentSchema.optional(),
  color: noteColorSchema.optional(),
  isPinned: z.boolean().optional(),
}).strict()

const updateNoteBodySchema = z.object({
  revision: z.number().int().min(0),
  content: tiptapDocumentSchema.optional(),
  color: noteColorSchema.optional(),
  isPinned: z.boolean().optional(),
}).strict().refine((value) => value.content !== undefined || value.color !== undefined || value.isPinned !== undefined, 'At least one editable field is required')

const reorderNoteBodySchema = z.object({
  noteId: objectIdSchema,
  revision: z.number().int().min(0),
  isPinned: z.boolean(),
  beforeId: objectIdSchema.nullable(),
  afterId: objectIdSchema.nullable(),
}).strict()

export const noteRoutes = new Hono<AppBindings>()

noteRoutes.get('/', async (c) => {
  const user = c.get('user')!
  const q = query(c, listNotesQuerySchema)
  return c.json(await listNotes(user, q))
})

noteRoutes.post('/', async (c) => {
  const user = c.get('user')!
  if (user.role === 'viewer') throw new AppError('FORBIDDEN', 'Viewers cannot create notes.')
  const input = await body(c, createNoteBodySchema)
  return c.json({ note: await createNote(user, input) }, 201)
})

noteRoutes.get('/:noteId', async (c) => {
  const user = c.get('user')!
  const { noteId } = params(c, noteParam)
  return c.json({ note: await getNote(user, noteId) })
})

noteRoutes.patch('/:noteId', async (c) => {
  const user = c.get('user')!
  const { noteId } = params(c, noteParam)
  const input = await body(c, updateNoteBodySchema)
  return c.json({ note: await updateNote(user, noteId, input) })
})

noteRoutes.post('/reorder', async (c) => {
  const user = c.get('user')!
  if (user.role === 'viewer') throw new AppError('FORBIDDEN', 'Viewers cannot reorder notes.')
  const input = await body(c, reorderNoteBodySchema)
  return c.json(await reorderNote(user, input))
})

noteRoutes.delete('/:noteId', async (c) => {
  const user = c.get('user')!
  const { noteId } = params(c, noteParam)
  await trashNote(user, noteId)
  return c.body(null, 204)
})

noteRoutes.post('/:noteId/restore', async (c) => {
  const user = c.get('user')!
  const { noteId } = params(c, noteParam)
  const input = await body(c, z.object({ revision: z.number().int().min(0).optional() }).strict())
  return c.json({ note: await restoreNote(user, noteId, input.revision) })
})

noteRoutes.get('/:noteId/shares', async (c) => {
  const user = c.get('user')!
  const { noteId } = params(c, noteParam)
  return c.json({ items: await listNoteShares(user, noteId) })
})

noteRoutes.post('/:noteId/shares', async (c) => {
  const user = c.get('user')!
  const { noteId } = params(c, noteParam)
  const input = await body(c, z.object({ userId: objectIdSchema, permission: sharePermissionSchema }).strict())
  return c.json({ share: await addNoteShare(user, noteId, input.userId, input.permission) }, 201)
})

noteRoutes.patch('/:noteId/shares/:userId', async (c) => {
  const user = c.get('user')!
  const { noteId, userId } = params(c, shareParam)
  const { permission } = await body(c, z.object({ permission: sharePermissionSchema }).strict())
  return c.json({ share: await updateNoteShare(user, noteId, userId, permission) })
})

noteRoutes.delete('/:noteId/shares/:userId', async (c) => {
  const user = c.get('user')!
  const { noteId, userId } = params(c, shareParam)
  await removeNoteShare(user, noteId, userId)
  return c.body(null, 204)
})
