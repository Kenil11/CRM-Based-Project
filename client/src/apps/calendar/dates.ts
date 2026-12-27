import type { NoteColor, User } from '../../core/types'

export type Repeat = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly'
export type LinkType = 'document' | 'whiteboard' | 'spreadsheet' | 'note'
export interface EventLink { type: LinkType; id: string; title: string }

export interface CalendarEvent {
  id: string
  title: string
  notes: string
  startsAt: string
  endsAt: string
  allDay: boolean
  color: NoteColor
  repeat: Repeat
  repeatUntil: string | null
  reminderMinutes: number | null
  owner: User | null
  attendees: User[]
  link: EventLink | null
  doneDays: string[]
  skippedDays: string[]
  canEdit: boolean
}

/** One appearance of an event on the calendar. `end` is exclusive, also for all-day events. */
export interface Occurrence { event: CalendarEvent; day: string; start: Date; end: Date; done: boolean }

const pad = (value: number) => String(value).padStart(2, '0')

/** Local calendar day as YYYY-MM-DD. */
export const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
export const timeKey = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`

/** Midnight local time for a YYYY-MM-DD day, or null when it is not a real day. */
export function parseDay(key: string | null | undefined) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key ?? '')
  if (!match) return null
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return dayKey(date) === key ? date : null
}

// Calendar arithmetic goes through the Date constructor, so it stays correct when clocks change.
export const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())
export const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, date.getHours(), date.getMinutes())
export const atMinutes = (day: Date, minutes: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes)
export const minutesOf = (date: Date) => date.getHours() * 60 + date.getMinutes()

export function addMonths(date: Date, months: number) {
  const last = new Date(date.getFullYear(), date.getMonth() + months + 1, 0).getDate()
  return new Date(date.getFullYear(), date.getMonth() + months, Math.min(date.getDate(), last))
}

/** 0 is Sunday. Follows the reader's region where the browser knows it. */
export const firstWeekday = (() => {
  try {
    const locale = new Intl.Locale(navigator.language) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } }
    return ((locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 1) % 7
  } catch { return 1 }
})()

export const startOfWeek = (date: Date, first = firstWeekday) => addDays(startOfDay(date), -((date.getDay() - first + 7) % 7))
export const daysFrom = (start: Date, count: number) => Array.from({ length: count }, (_, index) => addDays(start, index))
/** Six whole weeks around a month. Every week that touches the month is inside it. */
export const monthDays = (date: Date, first = firstWeekday) => daysFrom(startOfWeek(new Date(date.getFullYear(), date.getMonth(), 1), first), 42)

function repeatsOn(repeat: Repeat, first: Date, day: Date) {
  if (repeat === 'daily') return true
  if (repeat === 'weekdays') return day.getDay() % 6 !== 0
  if (repeat === 'weekly') return day.getDay() === first.getDay()
  // A monthly event on the 31st uses the last day of shorter months.
  return day.getDate() === Math.min(first.getDate(), new Date(day.getFullYear(), day.getMonth() + 1, 0).getDate())
}

/** First start and end in local time. All-day events are stored as UTC days. */
export function eventTimes(event: Pick<CalendarEvent, 'startsAt' | 'endsAt' | 'allDay'>) {
  if (!event.allDay) return { start: new Date(event.startsAt), end: new Date(event.endsAt) }
  return { start: parseDay(event.startsAt.slice(0, 10))!, end: addDays(parseDay(event.endsAt.slice(0, 10))!, 1) }
}

export function occurrencesBetween(events: CalendarEvent[], from: Date, to: Date): Occurrence[] {
  const result: Occurrence[] = []
  for (const event of events) {
    const { start, end } = eventTimes(event)
    const add = (startsAt: Date, endsAt: Date) => {
      const day = dayKey(startsAt)
      if (startsAt >= to || endsAt <= from || event.skippedDays.includes(day)) return
      const done = event.repeat === 'none' ? event.doneDays.length > 0 : event.doneDays.includes(day)
      result.push({ event, day, start: startsAt, end: endsAt, done })
    }
    if (event.repeat === 'none') { add(start, end); continue }
    const first = startOfDay(start)
    const length = end.getTime() - start.getTime()
    // An overnight event can begin the day before the visible range.
    let day = new Date(Math.max(first.getTime(), addDays(startOfDay(from), -1).getTime()))
    for (; day < to && (!event.repeatUntil || dayKey(day) <= event.repeatUntil); day = addDays(day, 1)) {
      if (!repeatsOn(event.repeat, first, day)) continue
      const startsAt = atMinutes(day, minutesOf(start))
      add(startsAt, event.allDay ? addDays(day, 1) : new Date(startsAt.getTime() + length))
    }
  }
  return result.sort((a, b) => Number(b.event.allDay) - Number(a.event.allDay) || a.start.getTime() - b.start.getTime() || b.end.getTime() - a.end.getTime())
}

export const onDay = (items: Occurrence[], day: Date) => {
  const next = addDays(day, 1)
  return items.filter((item) => item.start < next && item.end > day)
}

export interface Placed<T> { item: T; top: number; bottom: number; column: number; columns: number }

/** Places timed items for one day in minutes, sharing the width where they overlap. */
export function layoutDay<T extends { start: Date; end: Date }>(items: T[], day: Date): Placed<T>[] {
  const next = addDays(day, 1)
  const placed = items.map((item) => {
    const top = item.start < day ? 0 : minutesOf(item.start)
    return { item, top, bottom: Math.max(item.end >= next ? 1440 : minutesOf(item.end), top + 20), column: 0, columns: 1 }
  }).sort((a, b) => a.top - b.top || b.bottom - a.bottom)
  let group: typeof placed = []
  let groupEnd = 0
  const close = () => { const columns = Math.max(0, ...group.map((entry) => entry.column + 1)); group.forEach((entry) => { entry.columns = columns }) }
  for (const entry of placed) {
    if (entry.top >= groupEnd) { close(); group = []; groupEnd = 0 }
    const taken = new Set(group.filter((other) => other.bottom > entry.top).map((other) => other.column))
    while (taken.has(entry.column)) entry.column += 1
    group.push(entry)
    groupEnd = Math.max(groupEnd, entry.bottom)
  }
  close()
  return placed
}

/** Reads a time out of a typed task: "3pm Call Maya" or "Review budget at 14:30". */
export function parseTask(text: string): { title: string; minutes: number | null } {
  const match = /(?:^|\s)(?:at\s+)?(?:(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([ap])m|([01]?\d|2[0-3]):([0-5]\d))(?=\s|$)/i.exec(text)
  if (!match) return { title: text.trim(), minutes: null }
  const title = `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`.replace(/\s+/g, ' ').trim()
  if (!title) return { title: text.trim(), minutes: null }
  const minutes = match[3]
    ? ((Number(match[1]) % 12) + (match[3].toLowerCase() === 'p' ? 12 : 0)) * 60 + Number(match[2] ?? 0)
    : Number(match[4]) * 60 + Number(match[5])
  return { title, minutes }
}

export const formatTime = (date: Date) => date.toLocaleTimeString([], date.getMinutes() ? { hour: 'numeric', minute: '2-digit' } : { hour: 'numeric' })
export const formatDay = (date: Date) => date.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })
export const formatRange = (item: Occurrence) => item.event.allDay ? 'All day' : `${formatTime(item.start)} – ${formatTime(item.end)}`
export const repeatLabels: Record<Repeat, string> = { none: 'Does not repeat', daily: 'Every day', weekdays: 'Every weekday', weekly: 'Every week', monthly: 'Every month' }
