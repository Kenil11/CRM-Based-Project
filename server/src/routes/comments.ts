import { Hono } from 'hono'
import { z } from 'zod'
import { objectIdSchema, paginationSchema } from '../core/schemas.js'
import type { AppBindings } from '../core/types.js'
import { body, params, query } from '../core/validation.js'
import {
  createComment,
  deleteCommentMessage,
  editCommentMessage,
  listComments,
  replyToComment,
  resolveCommentThread,
} from '../services/comments.service.js'

const documentParam = z.object({ documentId: objectIdSchema })
const threadParam = z.object({ documentId: objectIdSchema, threadId: objectIdSchema })
const messageParam = z.object({ documentId: objectIdSchema, threadId: objectIdSchema, messageId: objectIdSchema })

const messageInputSchema = z.object({
  body: z.string().trim().min(1).max(5000),
  mentionUserIds: z.array(objectIdSchema).max(100).default([]),
}).strict()

const relativePosSchema = z.string().min(1).max(5464).regex(/^[A-Za-z0-9+/_=-]+$/)

const createCommentBodySchema = messageInputSchema.extend({
  anchor: z.object({
    startRelativePosition: relativePosSchema,
    endRelativePosition: relativePosSchema,
    quote: z.string().trim().min(1).max(500),
  }).strict(),
}).strict()

export const commentRoutes = new Hono<AppBindings>()

commentRoutes.get('/:documentId/comments', async (c) => {
  const actor = c.get('user')!
  const { documentId } = params(c, documentParam)
  const q = query(c, paginationSchema.extend({ status: z.enum(['open', 'resolved', 'all']).default('open') }))
  return c.json(await listComments(actor, documentId, q))
})

commentRoutes.post('/:documentId/comments', async (c) => {
  const actor = c.get('user')!
  const { documentId } = params(c, documentParam)
  const input = await body(c, createCommentBodySchema)
  return c.json({ thread: await createComment(actor, documentId, input) }, 201)
})

commentRoutes.post('/:documentId/comments/:threadId/replies', async (c) => {
  const actor = c.get('user')!
  const { documentId, threadId } = params(c, threadParam)
  const input = await body(c, messageInputSchema)
  return c.json({ message: await replyToComment(actor, documentId, threadId, input) }, 201)
})

commentRoutes.patch('/:documentId/comments/:threadId/messages/:messageId', async (c) => {
  const actor = c.get('user')!
  const { documentId, threadId, messageId } = params(c, messageParam)
  const input = await body(c, messageInputSchema)
  return c.json({ message: await editCommentMessage(actor, documentId, threadId, messageId, input) })
})

commentRoutes.delete('/:documentId/comments/:threadId/messages/:messageId', async (c) => {
  const actor = c.get('user')!
  const { documentId, threadId, messageId } = params(c, messageParam)
  await deleteCommentMessage(actor, documentId, threadId, messageId)
  return c.body(null, 204)
})

commentRoutes.post('/:documentId/comments/:threadId/resolve', async (c) => {
  const actor = c.get('user')!
  const { documentId, threadId } = params(c, threadParam)
  const { resolved } = await body(c, z.object({ resolved: z.boolean() }).strict())
  return c.json({ thread: await resolveCommentThread(actor, documentId, threadId, resolved) })
})
