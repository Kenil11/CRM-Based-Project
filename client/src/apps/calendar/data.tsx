import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { api } from '../../core/api'
import { queryClient } from '../../core/query'
import { useToast } from '../../core/toast'
import type { NoteColor, User } from '../../core/types'
import { Button } from '../../components/ui'
import { addDays, dayKey, monthDays, occurrencesBetween, type CalendarEvent, type EventLink, type Occurrence, type Repeat } from './dates'

export interface EventDraft {
  title: string
  notes: string
  /** For all-day events, local midnight of the first and last day. */
  start: Date
  end: Date
  allDay: boolean
  color: NoteColor
  repeat: Repeat
  repeatUntil: string | null
  reminderMinutes: number | null
  attendees: User[]
  link: EventLink | null
}

export const newDraft = (start: Date, end: Date, extra: Partial<EventDraft> = {}): EventDraft => ({
  title: '', notes: '', start, end, allDay: false, color: 'blue', repeat: 'none', repeatUntil: null, reminderMinutes: null, attendees: [], link: null, ...extra,
})

const instant = (date: Date, allDay: boolean) => allDay ? `${dayKey(date)}T00:00:00.000Z` : date.toISOString()
export const timing = (start: Date, end: Date, allDay: boolean) => ({ startsAt: instant(start, allDay), endsAt: instant(end, allDay) })

const toBody = ({ start, end, attendees, link, ...rest }: EventDraft) => ({
  ...rest,
  ...timing(start, end, rest.allDay),
  attendeeIds: attendees.map((person) => person.id),
  link: link && { type: link.type, id: link.id },
})

const ranges = ['calendar', 'range'] as const
type Range = { items: CalendarEvent[] }
const change = (id: string, next: (event: CalendarEvent) => CalendarEvent | null) =>
  queryClient.setQueriesData<Range>({ queryKey: ranges }, (data) => data && { items: data.items.flatMap((item) => item.id === id ? next(item) ?? [] : item) })
const refresh = () => queryClient.invalidateQueries({ queryKey: ['calendar'] })

/** Everything on the calendar in the six weeks around a day. Home, reminders and the planner share this cache. */
export function useCalendar(date: Date, refetchInterval?: number) {
  const month = `${date.getFullYear()}-${date.getMonth()}`
  const days = useMemo(() => monthDays(date), [month]) // eslint-disable-line react-hooks/exhaustive-deps
  const query = useQuery({
    queryKey: [...ranges, dayKey(days[0])],
    // All-day events are UTC days, so ask for one extra day on each side.
    queryFn: () => api<Range>(`/calendar/events?${new URLSearchParams({ from: addDays(days[0], -1).toISOString(), to: addDays(days[41], 2).toISOString() })}`),
    placeholderData: keepPreviousData,
    refetchInterval,
  })
  const items = query.data?.items
  const occurrences = useMemo(() => occurrencesBetween(items ?? [], days[0], addDays(days[41], 1)), [items, days])
  return { query, days, occurrences }
}

export function useCalendarActions() {
  const toast = useToast()
  const fail = (title: string) => (error: Error) => { void refresh(); toast.push({ title, description: error.message, tone: 'error' }) }

  const create = useMutation({
    mutationFn: (draft: EventDraft) => api<{ event: CalendarEvent }>('/calendar/events', { method: 'POST', body: toBody(draft) }),
    onSuccess: refresh,
    onError: fail('Could not add event'),
  })
  const update = useMutation({
    mutationFn: ({ id, draft }: { id: string; draft: EventDraft }) => api<{ event: CalendarEvent }>(`/calendar/events/${id}`, { method: 'PATCH', body: toBody(draft) }),
    onSuccess: refresh,
    onError: fail('Could not save event'),
  })
  const move = useMutation({
    mutationFn: ({ id, start, end }: { id: string; start: Date; end: Date }) => api(`/calendar/events/${id}`, { method: 'PATCH', body: timing(start, end, false) }),
    onMutate: async ({ id, start, end }) => {
      await queryClient.cancelQueries({ queryKey: ranges })
      change(id, (event) => ({ ...event, ...timing(start, end, false) }))
    },
    onSuccess: refresh,
    onError: fail('Could not move event'),
  })
  const toggleDone = useMutation({
    // A one-off event keeps its tick when it moves to another day, so clear the day it was stored with.
    mutationFn: ({ event, day, done }: Occurrence) => api(`/calendar/events/${event.id}/days/${done && event.repeat === 'none' ? event.doneDays[0] : day}`, { method: 'PATCH', body: { done: !done } }),
    onMutate: async ({ event, day, done }) => {
      await queryClient.cancelQueries({ queryKey: ranges })
      change(event.id, (item) => ({ ...item, doneDays: !done ? [...item.doneDays, day] : item.repeat === 'none' ? [] : item.doneDays.filter((key) => key !== day) }))
    },
    onSuccess: refresh,
    onError: fail('Could not update event'),
  })

  const undoToast = (title: string, undo: () => Promise<unknown>) => {
    const id = toast.push({
      title,
      action: <Button size="xs" variant="secondary" onClick={() => { toast.dismiss(id); undo().then(refresh, fail('Could not undo')) }}>Undo</Button>,
    })
  }
  const remove = useMutation({
    mutationFn: (event: CalendarEvent) => api(`/calendar/events/${event.id}`, { method: 'DELETE' }),
    onSuccess: (_, event) => {
      change(event.id, () => null)
      void refresh()
      undoToast('Event deleted', () => api(`/calendar/events/${event.id}/restore`, { method: 'POST', body: {} }))
    },
    onError: fail('Could not delete event'),
  })
  const skip = useMutation({
    mutationFn: ({ event, day }: Occurrence) => api(`/calendar/events/${event.id}/days/${day}`, { method: 'PATCH', body: { skipped: true } }),
    onSuccess: (_, { event, day }) => {
      void refresh()
      undoToast('Removed from this day', () => api(`/calendar/events/${event.id}/days/${day}`, { method: 'PATCH', body: { skipped: false } }))
    },
    onError: fail('Could not remove this day'),
  })
  const leave = useMutation({
    mutationFn: (event: CalendarEvent) => api(`/calendar/events/${event.id}/leave`, { method: 'POST', body: {} }),
    onSuccess: () => { void refresh(); toast.push({ title: 'Removed from your calendar' }) },
    onError: fail('Could not remove event'),
  })
  return { create, update, move, toggleDone, remove, skip, leave }
}
