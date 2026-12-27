import { describe, expect, it } from 'vitest'
import { addMonths, dayKey, layoutDay, monthDays, occurrencesBetween, onDay, parseDay, parseTask, type CalendarEvent } from './dates'

const at = (day: number, hour = 0, minute = 0) => new Date(2026, 11, day, hour, minute)
const event = (value: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'a', title: 'Plan', notes: '', startsAt: at(7, 9).toISOString(), endsAt: at(7, 10).toISOString(), allDay: false, color: 'blue', repeat: 'none', repeatUntil: null,
  reminderMinutes: null, owner: null, attendees: [], link: null, doneDays: [], skippedDays: [], canEdit: true, ...value,
})
const days = (value: Partial<CalendarEvent>, from = at(1), to = new Date(2027, 0, 1)) => occurrencesBetween([event(value)], from, to).map((item) => item.day.slice(5))

describe('calendar dates', () => {
  it('covers every week of a month and clamps month steps', () => {
    const grid = monthDays(at(27), 1)
    expect([dayKey(grid[0]), dayKey(grid[41]), grid.length]).toEqual(['2026-11-30', '2027-01-10', 42])
    expect(dayKey(addMonths(new Date(2027, 0, 31), 1))).toBe('2027-02-28')
    expect(parseDay('2026-02-31')).toBeNull()
  })

  it('repeats, stops, skips days and keeps local start times', () => {
    expect(days({ repeat: 'weekly' })).toEqual(['12-07', '12-14', '12-21', '12-28'])
    expect(days({ repeat: 'weekdays', repeatUntil: '2026-12-15' })).toEqual(['12-07', '12-08', '12-09', '12-10', '12-11', '12-14', '12-15'])
    expect(days({ repeat: 'daily', repeatUntil: '2026-12-10', skippedDays: ['2026-12-08'] })).toEqual(['12-07', '12-09', '12-10'])
    const spring = occurrencesBetween([event({ repeat: 'daily' })], new Date(2027, 2, 1), new Date(2027, 3, 30))
    expect(new Set(spring.map((item) => item.start.getHours()))).toEqual(new Set([9]))
  })

  it('uses the last day of short months for a monthly event on the 31st', () => {
    const items = occurrencesBetween([event({ startsAt: at(31, 9).toISOString(), endsAt: at(31, 10).toISOString(), repeat: 'monthly' })], at(1), new Date(2027, 3, 1))
    expect(items.map((item) => item.day)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31'])
  })

  it('keeps all-day events on their calendar days in every time zone', () => {
    const [item] = occurrencesBetween([event({ allDay: true, startsAt: '2026-12-07T00:00:00.000Z', endsAt: '2026-12-08T00:00:00.000Z' })], at(1), at(31))
    expect([dayKey(item.start), dayKey(item.end)]).toEqual(['2026-12-07', '2026-12-09'])
    expect([onDay([item], at(6)), onDay([item], at(7)), onDay([item], at(8)), onDay([item], at(9))].map((list) => list.length)).toEqual([0, 1, 1, 0])
  })

  it('shows an overnight repeat that began before the visible range', () => {
    const night = { startsAt: at(7, 23).toISOString(), endsAt: at(8, 1).toISOString(), repeat: 'daily' as const }
    expect(days(night, at(10), at(11))).toEqual(['12-09', '12-10'])
  })

  it('ticks repeats by day and one-off events as a whole', () => {
    const list = occurrencesBetween([event({ repeat: 'daily', repeatUntil: '2026-12-08', doneDays: ['2026-12-08'] })], at(1), at(31))
    expect(list.map((item) => item.done)).toEqual([false, true])
    expect(occurrencesBetween([event({ doneDays: ['2026-12-01'] })], at(1), at(31))[0].done).toBe(true)
  })

  it('shares width only between events that overlap', () => {
    const block = (start: number, end: number) => ({ start: at(7, start), end: at(7, end) })
    const placed = layoutDay([block(9, 11), block(10, 12), block(11, 12), block(13, 14)], at(7))
    expect(placed.map(({ column, columns }) => [column, columns])).toEqual([[0, 2], [1, 2], [0, 2], [0, 1]])
  })

  it('reads times from typed tasks without guessing at plain numbers', () => {
    expect(parseTask('3pm Call Maya')).toEqual({ title: 'Call Maya', minutes: 900 })
    expect(parseTask('Review budget at 14:30')).toEqual({ title: 'Review budget', minutes: 870 })
    expect(parseTask('12:15 am Backup')).toEqual({ title: 'Backup', minutes: 15 })
    expect(parseTask('Buy 12 pens')).toEqual({ title: 'Buy 12 pens', minutes: null })
  })
})
