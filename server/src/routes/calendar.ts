import { Hono } from 'hono'
import { z } from 'zod'
import { AppError } from '../core/errors.js'
import { noteColorSchema, objectIdSchema } from '../core/schemas.js'
import type { AppBindings, AuthUser } from '../core/types.js'
import { body, emptyBody, params, query } from '../core/validation.js'
import {
  createEvent, deleteEvent, getEvent, leaveEvent, listEvents, restoreEvent, updateEvent, updateOccurrence,
} from '../services/calendar.service.js'

const maxRangeMs = 62 * 86_400_000
const instant = z.iso.datetime({ offset: true })
const day = z.iso.date()
const eventParam = z.object({ eventId: objectIdSchema })
const dayParam = eventParam.extend({ day })

const rangeSchema = z.object({ from: instant, to: instant }).refine(({ from, to }) => {
  const length = Date.parse(to) - Date.parse(from)
  return length > 0 && length <= maxRangeMs
}, 'Choose a range of up to 62 days')

const fields = {
  title: z.string().trim().min(1).max(150),
  notes: z.string().max(2000),
  startsAt: instant,
  endsAt: instant,
  allDay: z.boolean(),
  color: noteColorSchema,
  repeat: z.enum(['none', 'daily', 'weekdays', 'weekly', 'monthly']),
  repeatUntil: day.nullable(),
  reminderMinutes: z.number().int().min(0).max(1440).nullable(),
  attendeeIds: z.array(objectIdSchema).max(50),
  link: z.object({ type: z.enum(['document', 'whiteboard', 'spreadsheet', 'note']), id: objectIdSchema }).strict().nullable(),
}
const createSchema = z.object({
  ...fields,
  notes: fields.notes.default(''),
  allDay: fields.allDay.default(false),
  color: fields.color.default('blue'),
  repeat: fields.repeat.default('none'),
  repeatUntil: fields.repeatUntil.default(null),
  reminderMinutes: fields.reminderMinutes.default(null),
  attendeeIds: fields.attendeeIds.default([]),
  link: fields.link.default(null),
}).strict()
const updateSchema = z.object(fields).partial().strict().refine((value) => Object.keys(value).length > 0, 'At least one editable field is required')
const occurrenceSchema = z.object({ done: z.boolean().optional(), skipped: z.boolean().optional() }).strict()
  .refine((value) => value.done !== undefined || value.skipped !== undefined, 'Choose what to change')

function requireEditor(user: AuthUser) {
  if (user.role === 'viewer') throw new AppError('FORBIDDEN', 'Viewers cannot create or change events.')
  return user
}

export const calendarRoutes = new Hono<AppBindings>()

calendarRoutes.get('/events', async (c) => c.json({ items: await listEvents(c.get('user')!, query(c, rangeSchema)) }))

calendarRoutes.post('/events', async (c) => {
  const user = requireEditor(c.get('user')!)
  return c.json({ event: await createEvent(user, await body(c, createSchema)) }, 201)
})

calendarRoutes.get('/events/:eventId', async (c) => c.json({ event: await getEvent(c.get('user')!, params(c, eventParam).eventId) }))

calendarRoutes.patch('/events/:eventId', async (c) => {
  const user = requireEditor(c.get('user')!)
  const { eventId } = params(c, eventParam)
  return c.json({ event: await updateEvent(user, eventId, await body(c, updateSchema)) })
})

calendarRoutes.patch('/events/:eventId/days/:day', async (c) => {
  const user = requireEditor(c.get('user')!)
  const { eventId, day: key } = params(c, dayParam)
  return c.json({ event: await updateOccurrence(user, eventId, key, await body(c, occurrenceSchema)) })
})

calendarRoutes.delete('/events/:eventId', async (c) => {
  await deleteEvent(requireEditor(c.get('user')!), params(c, eventParam).eventId)
  return c.body(null, 204)
})

calendarRoutes.post('/events/:eventId/restore', async (c) => {
  await emptyBody(c)
  return c.json({ event: await restoreEvent(requireEditor(c.get('user')!), params(c, eventParam).eventId) })
})

calendarRoutes.post('/events/:eventId/leave', async (c) => {
  await emptyBody(c)
  await leaveEvent(c.get('user')!, params(c, eventParam).eventId)
  return c.body(null, 204)
})
