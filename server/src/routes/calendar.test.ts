import { afterEach, describe, expect, it, vi } from 'vitest'
import { Hono } from 'hono'
import { errorResponse } from '../core/errors.js'
import type { AppBindings, AuthUser } from '../core/types.js'
import { CalendarEvent } from '../models/calendar-event.js'
import { assertTiming } from '../services/calendar.service.js'
import { calendarRoutes } from './calendar.js'

const editor: AuthUser = { id: '507f1f77bcf86cd799439012', email: 'editor@test', displayName: 'Editor', role: 'editor', avatarUrl: null, isActive: true, tokenVersion: 0 }
const eventId = '507f1f77bcf86cd799439099'
const valid = { title: 'Standup', startsAt: '2026-12-28T09:00:00.000Z', endsAt: '2026-12-28T09:30:00.000Z' }

function send(method: string, path: string, value?: unknown, user = editor) {
  const app = new Hono<AppBindings>()
  app.use('*', async (c, next) => { c.set('requestId', 'test'); c.set('user', user); await next() })
  app.route('/', calendarRoutes)
  app.onError((error, c) => errorResponse(c, error))
  return app.request(path, { method, headers: { 'content-type': 'application/json' }, body: value === undefined ? undefined : JSON.stringify(value) })
}
const found = (value: unknown) => ({ lean: async () => value }) as never

afterEach(() => vi.restoreAllMocks())

describe('calendar routes', () => {
  it('keeps company Viewers read-only', async () => {
    const viewer = { ...editor, role: 'viewer' as const }
    for (const [method, path, value] of [['POST', '/events', valid], ['PATCH', `/events/${eventId}`, { title: 'x' }], ['PATCH', `/events/${eventId}/days/2026-12-28`, { done: true }], ['DELETE', `/events/${eventId}`]] as const) {
      expect((await send(method, path, value, viewer)).status, `${method} ${path}`).toBe(403)
    }
  })

  it('rejects invalid ranges, times, days and unknown fields before touching the database', async () => {
    const cases: Array<[string, string, unknown?]> = [
      ['GET', '/events'],
      ['GET', '/events?from=2026-01-01T00:00:00Z&to=2026-06-01T00:00:00Z'],
      ['POST', '/events', { ...valid, title: ' ' }],
      ['POST', '/events', { ...valid, endsAt: valid.startsAt }],
      ['POST', '/events', { ...valid, ownerId: eventId }],
      ['PATCH', `/events/${eventId}`, {}],
      ['PATCH', `/events/${eventId}/days/2026-02-31`, { done: true }],
    ]
    for (const [method, path, value] of cases) expect((await send(method, path, value)).status, `${method} ${path}`).toBe(400)
  })

  it('does not let an invited person change the event', async () => {
    vi.spyOn(CalendarEvent, 'findOne').mockReturnValue(found({ _id: eventId, ownerId: '507f1f77bcf86cd799439055', attendeeIds: [editor.id] }))
    const update = vi.spyOn(CalendarEvent, 'findOneAndUpdate')
    expect((await send('PATCH', `/events/${eventId}`, { title: 'Mine now' })).status).toBe(403)
    expect(update).not.toHaveBeenCalled()
  })

  it('hides events from people who are not on them, including admins', async () => {
    const findOne = vi.spyOn(CalendarEvent, 'findOne').mockReturnValue(found(null))
    expect((await send('GET', `/events/${eventId}`, undefined, { ...editor, role: 'admin' })).status).toBe(404)
    expect(findOne.mock.calls[0]?.[0]).toMatchObject({ $or: [{ ownerId: editor.id }, { attendeeIds: editor.id }] })
  })
})

describe('event timing', () => {
  const at = (startsAt: string, endsAt: string, extra = {}) => () => assertTiming({ startsAt: new Date(startsAt), endsAt: new Date(endsAt), allDay: false, repeat: 'none', repeatUntil: null, ...extra })
  it('allows single all-day events and overnight events', () => {
    expect(at('2026-12-28', '2026-12-28', { allDay: true })).not.toThrow()
    expect(at('2026-12-28T22:00Z', '2026-12-29T02:00Z')).not.toThrow()
  })
  it('limits length and keeps repeating events within one day', () => {
    expect(at('2026-01-01', '2026-03-01')).toThrow(/31 days/)
    expect(at('2026-12-28', '2026-12-30', { repeat: 'weekly' })).toThrow(/one day/)
    expect(at('2026-12-28T09:00Z', '2026-12-28T10:00Z', { repeat: 'daily', repeatUntil: '2026-12-01' })).toThrow(/after the event starts/)
  })
})
