import { Hono } from 'hono'
import { z } from 'zod'
import { objectIdSchema, paginationSchema, passwordSchema, roleSchema } from '../core/schemas.js'
import type { AppBindings } from '../core/types.js'
import { body, params, query } from '../core/validation.js'
import { issueInvitation } from '../services/invitations.service.js'
import {
  createUser,
  getUserById,
  listUsers,
  resetUserPassword,
  searchDirectoryUsers,
  updateUser,
} from '../services/users.service.js'

const idParam = z.object({ userId: objectIdSchema })
const avatar = z.string().url().startsWith('https://').nullable()

const listUsersQuerySchema = paginationSchema.extend({
  search: z.string().max(100).optional(),
  role: roleSchema.optional(),
  status: z.enum(['active', 'disabled', 'all']).default('all'),
  sort: z.enum(['displayName', 'email', 'createdAt']).default('displayName'),
  order: z.enum(['asc', 'desc']).default('asc'),
})

const createUserBodySchema = z.object({
  email: z.string().email().max(254).transform((value) => value.toLowerCase()),
  displayName: z.string().trim().min(1).max(100),
  role: roleSchema,
  password: passwordSchema,
  avatarUrl: avatar.optional().default(null),
}).strict()

const updateUserBodySchema = z.object({
  displayName: z.string().trim().min(1).max(100).optional(),
  role: roleSchema.optional(),
  avatarUrl: avatar.optional(),
  isActive: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one field is required')

const resetPasswordBodySchema = z.object({ password: passwordSchema }).strict()
const invitationSchema = z.object({
  email: createUserBodySchema.shape.email,
  role: z.enum(['editor', 'viewer']),
}).strict()

const directoryQuerySchema = z.object({
  search: z.string().trim().min(1).max(100),
  limit: z.coerce.number().int().min(1).max(20).default(10),
  resourceType: z.enum(['document', 'note']).optional(),
  resourceId: objectIdSchema.optional(),
}).refine((value) => Boolean(value.resourceType) === Boolean(value.resourceId), 'resourceType and resourceId must be supplied together')

export const userRoutes = new Hono<AppBindings>()

userRoutes.get('/', async (c) => {
  const q = query(c, listUsersQuerySchema)
  return c.json(await listUsers(q))
})

userRoutes.post('/', async (c) => {
  const input = await body(c, createUserBodySchema)
  return c.json({ user: await createUser(input) }, 201)
})

userRoutes.post('/invitations', async (c) => {
  const input = await body(c, invitationSchema)
  c.header('Cache-Control', 'no-store')
  return c.json(await issueInvitation(input), 201)
})

userRoutes.get('/:userId', async (c) => {
  const { userId } = params(c, idParam)
  return c.json({ user: await getUserById(userId) })
})

userRoutes.patch('/:userId', async (c) => {
  const { userId } = params(c, idParam)
  const input = await body(c, updateUserBodySchema)
  return c.json({ user: await updateUser(userId, input) })
})

userRoutes.post('/:userId/reset-password', async (c) => {
  const { userId } = params(c, idParam)
  const { password } = await body(c, resetPasswordBodySchema)
  await resetUserPassword(userId, password)
  return c.body(null, 204)
})

export const directoryRoutes = new Hono<AppBindings>()

directoryRoutes.get('/users', async (c) => {
  const actor = c.get('user')!
  const q = query(c, directoryQuerySchema)
  return c.json({ items: await searchDirectoryUsers(actor, q) })
})
