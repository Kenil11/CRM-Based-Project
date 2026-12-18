import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../core/types.js'
import { AppError } from '../core/errors.js'
import { body, params, query } from '../core/validation.js'
import { objectIdSchema } from '../core/schemas.js'
import { createAttempt, finishAttempt } from '../services/typing/attempts.js'
import { keySchema, maxElapsedMs, maxEvents, modeSchema, settingsSchema } from '../services/typing/settings.js'
import { RateLimit } from '../services/typing/rate.js'
import {
  deletePreset, leaderboard, listBests, listHistory, listPresets, savePreset,
} from '../services/typing/store.js'

const challenge = z.object({ settings: settingsSchema }).strict()
const submission = z.object({
  attemptId: z.string().uuid(),
  elapsedMs: z.number().int().min(1).max(maxElapsedMs),
  events: z.array(z.tuple([z.number().min(0).max(maxElapsedMs), keySchema])).min(1).max(maxEvents),
}).strict()
const preset = challenge.extend({ name: z.string().trim().min(1).max(40) })
const limit = z.coerce.number().int().min(1).max(100).default(25)
const ranking = z.object({
  mode: modeSchema.optional(),
  period: z.enum(['daily', 'weekly', 'all']).default('all'),
  limit,
}).strict()

export const typingRoutes = new Hono<AppBindings>()
const reads = new RateLimit(180, 60_000)
const writes = new RateLimit(90, 60_000)

typingRoutes.use('*', async (c, next) => {
  const limiter = c.req.method === 'GET' ? reads : writes
  if (!limiter.allow(c.get('user')!.id)) {
    throw new AppError('RATE_LIMITED', 'Too many typing requests. Please wait a minute.', { retryAfter: 60 })
  }
  await next()
})

typingRoutes.post('/attempts', async c => {
  const input = await body(c, challenge)
  return c.json(createAttempt(c.get('user')!.id, input.settings), 201)
})

typingRoutes.post('/results', async c => {
  const input = await body(c, submission)
  return c.json({ result: await finishAttempt(c.get('user')!, input) }, 201)
})

typingRoutes.get('/history', async c => {
  const filters = query(c, z.object({ limit }).strict())
  return c.json({ items: await listHistory(c.get('user')!.id, filters.limit) })
})

typingRoutes.get('/bests', async c => c.json({ items: await listBests(c.get('user')!.id) }))

typingRoutes.get('/leaderboard', async c => c.json({ items: await leaderboard(query(c, ranking)) }))

typingRoutes.get('/presets', async c => c.json({ items: await listPresets(c.get('user')!.id) }))

typingRoutes.post('/presets', async c => {
  const input = await body(c, preset)
  return c.json({ preset: await savePreset(c.get('user')!.id, input.name, input.settings) }, 201)
})

typingRoutes.delete('/presets/:id', async c => {
  const { id } = params(c, z.object({ id: objectIdSchema }))
  await deletePreset(c.get('user')!.id, id)
  return c.body(null, 204)
})
