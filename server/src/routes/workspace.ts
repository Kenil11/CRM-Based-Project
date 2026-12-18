import { Hono } from 'hono'
import { z } from 'zod'
import { objectIdSchema, paginationSchema } from '../core/schemas.js'
import type { AppBindings } from '../core/types.js'
import { body, emptyBody, params, query } from '../core/validation.js'
import {
  getDashboardData,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  searchWorkspace,
} from '../services/workspace.service.js'

const searchQuerySchema = paginationSchema.extend({
  q: z.string().trim().min(1).max(200),
  types: z.string().default('document,note'),
})

const notificationsQuerySchema = paginationSchema.extend({
  unreadOnly: z.enum(['true', 'false']).default('false'),
})

const notificationParam = z.object({ id: objectIdSchema })
const notificationReadSchema = z.object({ read: z.boolean() }).strict()

export const workspaceRoutes = new Hono<AppBindings>()

workspaceRoutes.get('/dashboard', async (c) => {
  const user = c.get('user')!
  return c.json(await getDashboardData(user))
})

workspaceRoutes.get('/search', async (c) => {
  const user = c.get('user')!
  const q = query(c, searchQuerySchema)
  return c.json(await searchWorkspace(user, q))
})

workspaceRoutes.get('/notifications', async (c) => {
  const user = c.get('user')!
  const q = query(c, notificationsQuerySchema)
  return c.json(await listNotifications(user, q))
})

workspaceRoutes.patch('/notifications/:id', async (c) => {
  const user = c.get('user')!
  const { id } = params(c, notificationParam)
  const { read } = await body(c, notificationReadSchema)
  return c.json(await markNotificationRead(user, id, read))
})

workspaceRoutes.post('/notifications/read-all', async (c) => {
  const user = c.get('user')!
  await emptyBody(c)
  return c.json(await markAllNotificationsRead(user))
})
