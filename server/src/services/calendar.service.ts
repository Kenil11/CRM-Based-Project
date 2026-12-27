import { AppError, forbidden, notFound } from '../core/errors.js'
import { escapeRegex } from '../core/schemas.js'
import type { AuthUser } from '../core/types.js'
import { CalendarEvent, type CalendarEventRecord, type EventLinkType, type EventRepeat } from '../models/calendar-event.js'
import { Document } from '../models/document.js'
import { Note, type NoteColor } from '../models/note.js'
import { Notification } from '../models/notification.js'
import { Spreadsheet } from '../models/spreadsheet.js'
import { User } from '../models/user.js'
import { accessibleFilter, getDocumentFor, getNoteFor, getSpreadsheetFor, usersById } from './resources.js'

const dayMs = 86_400_000
const maxEventsPerRange = 1000

export interface EventInput {
  title: string
  notes: string
  startsAt: string
  endsAt: string
  allDay: boolean
  color: NoteColor
  repeat: EventRepeat
  repeatUntil: string | null
  reminderMinutes: number | null
  attendeeIds: string[]
  link: { type: EventLinkType; id: string } | null
}
type StoredEvent = CalendarEventRecord & { _id: unknown }

/** A calendar is personal: only the owner and invited people see an event, whatever their company role. */
export function calendarFilter(user: AuthUser) {
  return { deletedAt: null, $or: [{ ownerId: user.id }, { attendeeIds: user.id }] }
}

export function assertTiming(value: { startsAt: Date; endsAt: Date; allDay: boolean; repeat: EventRepeat; repeatUntil: string | null }) {
  const length = value.endsAt.getTime() - value.startsAt.getTime()
  const fail = (field: string, message: string) => { throw new AppError('VALIDATION_ERROR', message, { fieldErrors: { [field]: [message] } }) }
  if (value.allDay ? length < 0 : length <= 0) fail('endsAt', 'The event must end after it starts.')
  if (length > 31 * dayMs) fail('endsAt', 'An event can last up to 31 days.')
  if (value.repeat !== 'none' && length > (value.allDay ? 0 : dayMs)) fail('repeat', 'A repeating event can last up to one day.')
  // A day of slack keeps this independent of the browser's time zone.
  if (value.repeat !== 'none' && value.repeatUntil && Date.parse(value.repeatUntil) + dayMs < value.startsAt.getTime()) {
    fail('repeatUntil', 'The repeat end date must be after the event starts.')
  }
}

async function assertLink(user: AuthUser, link: EventInput['link']) {
  if (!link) return
  if (link.type === 'note') await getNoteFor(user, link.id)
  else if (link.type === 'spreadsheet') await getSpreadsheetFor(user, link.id)
  else {
    const { document } = await getDocumentFor(user, link.id)
    if ((document.kind === 'whiteboard') !== (link.type === 'whiteboard')) throw notFound('The linked file was not found.')
  }
}

async function assertAttendees(user: AuthUser, ids: string[]) {
  const unique = [...new Set(ids)].filter((id) => id !== user.id)
  if (unique.length && await User.countDocuments({ _id: { $in: unique }, isActive: true }) !== unique.length) {
    throw notFound('One of the invited people was not found.')
  }
  return unique
}

/** Resolves linked files, leaving out any the reader cannot open. */
async function linkTitles(events: StoredEvent[], user: AuthUser) {
  const ids = (...types: EventLinkType[]) => events.flatMap((event) => event.link && types.includes(event.link.type) ? [event.link.id] : [])
  const visible = (list: unknown[]) => ({ _id: { $in: list }, ...accessibleFilter(user), deletedAt: null }) as Record<string, any>
  const documentIds = ids('document', 'whiteboard')
  const sheetIds = ids('spreadsheet')
  const noteIds = ids('note')
  const [documents, sheets, notes] = await Promise.all([
    documentIds.length ? Document.find(visible(documentIds)).select('title').lean() : [],
    sheetIds.length ? Spreadsheet.find(visible(sheetIds)).select('title').lean() : [],
    noteIds.length ? Note.find(visible(noteIds)).select('plainText').lean() : [],
  ])
  return new Map<string, string>([
    ...documents.map((item): [string, string] => [String(item._id), item.title]),
    ...sheets.map((item): [string, string] => [String(item._id), item.title]),
    ...notes.map((item): [string, string] => [String(item._id), item.plainText.slice(0, 80) || 'Empty note']),
  ])
}

async function serializeEvents(events: StoredEvent[], user: AuthUser) {
  const [people, titles] = await Promise.all([
    usersById(events.flatMap((event) => [event.ownerId, ...event.attendeeIds])),
    linkTitles(events, user),
  ])
  return events.map((event) => {
    const title = event.link && titles.get(String(event.link.id))
    return {
      id: String(event._id),
      title: event.title,
      notes: event.notes,
      startsAt: event.startsAt.toISOString(),
      endsAt: event.endsAt.toISOString(),
      allDay: event.allDay,
      color: event.color,
      repeat: event.repeat,
      repeatUntil: event.repeatUntil,
      reminderMinutes: event.reminderMinutes,
      owner: people.get(String(event.ownerId)) ?? null,
      attendees: event.attendeeIds.flatMap((id) => people.get(String(id)) ?? []),
      link: event.link && title ? { type: event.link.type, id: String(event.link.id), title } : null,
      doneDays: event.doneDays,
      skippedDays: event.skippedDays,
      canEdit: String(event.ownerId) === user.id && user.role !== 'viewer',
    }
  })
}

const serializeEvent = async (event: StoredEvent, user: AuthUser) => (await serializeEvents([event], user))[0]!

async function getOwnEvent(user: AuthUser, id: string, deleted = false) {
  const event = await CalendarEvent.findOne(deleted ? { _id: id, ownerId: user.id } : { _id: id, ...calendarFilter(user) }).lean()
  if (!event) throw notFound('The event was not found.')
  if (String(event.ownerId) !== user.id || user.role === 'viewer') throw forbidden('Only the person who created this event can change it.')
  return event as StoredEvent
}

async function invite(user: AuthUser, event: StoredEvent, userIds: string[]) {
  if (!userIds.length) return
  await Notification.insertMany(userIds.map((userId) => ({
    userId, type: 'share' as const, actorId: user.id, resourceType: 'event' as const, resourceId: String(event._id), payload: { title: event.title },
  })))
}

export async function listEvents(user: AuthUser, range: { from: string; to: string }) {
  const from = new Date(range.from)
  const events = await CalendarEvent.find({
    deletedAt: null,
    startsAt: { $lt: new Date(range.to) },
    $and: [
      { $or: [{ ownerId: user.id }, { attendeeIds: user.id }] },
      { $or: [
        { repeat: 'none', endsAt: { $gte: from } },
        { repeat: { $ne: 'none' }, repeatUntil: null },
        { repeat: { $ne: 'none' }, repeatUntil: { $gte: new Date(from.getTime() - dayMs).toISOString().slice(0, 10) } },
      ] },
    ],
  }).sort({ startsAt: 1, _id: 1 }).limit(maxEventsPerRange).lean()
  return serializeEvents(events as StoredEvent[], user)
}

export async function getEvent(user: AuthUser, id: string) {
  const event = await CalendarEvent.findOne({ _id: id, ...calendarFilter(user) }).lean()
  if (!event) throw notFound('The event was not found.')
  return serializeEvent(event as StoredEvent, user)
}

export async function createEvent(user: AuthUser, input: EventInput) {
  const timing = { ...input, startsAt: new Date(input.startsAt), endsAt: new Date(input.endsAt) }
  assertTiming(timing)
  await assertLink(user, input.link)
  const attendeeIds = await assertAttendees(user, input.attendeeIds)
  const event = (await CalendarEvent.create({ ...timing, attendeeIds, ownerId: user.id } as never) as unknown as { toObject(): StoredEvent }).toObject()
  await invite(user, event, attendeeIds)
  return serializeEvent(event, user)
}

export async function updateEvent(user: AuthUser, id: string, input: Partial<EventInput>) {
  const current = await getOwnEvent(user, id)
  const { startsAt, endsAt, ...rest } = input
  const change: Record<string, unknown> = { ...rest }
  if (startsAt) change.startsAt = new Date(startsAt)
  if (endsAt) change.endsAt = new Date(endsAt)
  assertTiming({ ...current, ...change } as CalendarEventRecord)
  if (input.link && String(current.link?.id) !== input.link.id) await assertLink(user, input.link)
  let added: string[] = []
  if (input.attendeeIds) {
    const attendeeIds = await assertAttendees(user, input.attendeeIds)
    const before = new Set(current.attendeeIds.map(String))
    added = attendeeIds.filter((userId) => !before.has(userId))
    change.attendeeIds = attendeeIds
  }
  const event = await CalendarEvent.findOneAndUpdate({ _id: id, ownerId: user.id, deletedAt: null }, { $set: change }, { new: true, runValidators: true }).lean()
  if (!event) throw notFound('The event was not found.')
  await invite(user, event as StoredEvent, added)
  return serializeEvent(event as StoredEvent, user)
}

/** Ticks off, or leaves out, a single day of an event. */
export async function updateOccurrence(user: AuthUser, id: string, day: string, input: { done?: boolean; skipped?: boolean }) {
  await getOwnEvent(user, id)
  const add: Record<string, string> = {}
  const remove: Record<string, string> = {}
  if (input.done !== undefined) (input.done ? add : remove).doneDays = day
  if (input.skipped !== undefined) (input.skipped ? add : remove).skippedDays = day
  const event = await CalendarEvent.findOneAndUpdate(
    { _id: id, ownerId: user.id, deletedAt: null },
    { ...(Object.keys(add).length ? { $addToSet: add } : {}), ...(Object.keys(remove).length ? { $pull: remove } : {}) },
    { new: true },
  ).lean()
  if (!event) throw notFound('The event was not found.')
  return serializeEvent(event as StoredEvent, user)
}

export async function deleteEvent(user: AuthUser, id: string) {
  await getOwnEvent(user, id)
  await CalendarEvent.updateOne({ _id: id, ownerId: user.id }, { $set: { deletedAt: new Date() } })
}

export async function restoreEvent(user: AuthUser, id: string) {
  await getOwnEvent(user, id, true)
  await CalendarEvent.updateOne({ _id: id, ownerId: user.id }, { $set: { deletedAt: null } })
  return getEvent(user, id)
}

export async function leaveEvent(user: AuthUser, id: string) {
  const result = await CalendarEvent.updateOne({ _id: id, attendeeIds: user.id, deletedAt: null }, { $pull: { attendeeIds: user.id } })
  if (!result.matchedCount) throw notFound('The event was not found.')
}

export async function searchEvents(user: AuthUser, text: string, limit: number) {
  const regex = { $regex: escapeRegex(text), $options: 'i' }
  const events = await CalendarEvent.find({
    deletedAt: null,
    $and: [{ $or: [{ ownerId: user.id }, { attendeeIds: user.id }] }, { $or: [{ title: regex }, { notes: regex }] }],
  }).sort({ updatedAt: -1, _id: -1 }).limit(limit).lean()
  return events.map((event) => ({
    type: 'event', id: String(event._id), title: event.title, excerpt: event.notes.slice(0, 240),
    startsAt: event.startsAt.toISOString(), allDay: event.allDay, updatedAt: event.updatedAt.toISOString(),
  }))
}
