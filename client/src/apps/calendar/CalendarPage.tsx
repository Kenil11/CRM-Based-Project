import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { api } from '../../core/api'
import { useAuth } from '../../core/auth'
import { useToast } from '../../core/toast'
import { canCreate } from '../../core/types'
import { Button, ErrorState, IconButton, Segmented } from '../../components/ui'
import { addDays, addMonths, atMinutes, dayKey, eventTimes, daysFrom, occurrencesBetween, parseDay, startOfDay, startOfWeek, type CalendarEvent, type Occurrence } from './dates'
import { newDraft, useCalendar, useCalendarActions, type EventDraft } from './data'
import { EventDialog } from './EventDialog'
import { fileTypes } from './files'
import { MonthGrid } from './MonthGrid'
import { Planner } from './Planner'
import { TimeGrid } from './TimeGrid'
import { useNow } from './useNow'
import './calendar.css'

type View = 'day' | 'week' | 'month'
const views: Array<{ value: View; label: string }> = [{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]
const isView = (value: string | null): value is View => views.some((view) => view.value === value)
const viewKey = 'northstar-calendar-view'

function initialView(): View {
  const saved = localStorage.getItem(viewKey)
  return isView(saved) ? saved : window.innerWidth < 1024 ? 'day' : 'week'
}

function heading(view: View, date: Date) {
  if (view === 'day') return date.toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })
  if (view === 'month') return date.toLocaleDateString([], { month: 'long', year: 'numeric' })
  const start = startOfWeek(date)
  const end = addDays(start, 6)
  const part = (day: Date, year: boolean) => day.toLocaleDateString([], { month: start.getMonth() === end.getMonth() ? 'long' : 'short', ...(year && { year: 'numeric' }) })
  return start.getMonth() === end.getMonth() ? part(start, true) : `${part(start, start.getFullYear() !== end.getFullYear())} – ${part(end, true)}`
}

export default function CalendarPage() {
  const { user } = useAuth()
  const toast = useToast()
  const editable = canCreate(user)
  const [search, setSearch] = useSearchParams()
  const now = useNow()
  const [view, setView] = useState<View>(initialView)
  const [open, setOpen] = useState<{ item: Occurrence | null; draft: EventDraft | null } | null>(null)
  const date = parseDay(search.get('date')) ?? startOfDay(now)
  const { query, days, occurrences } = useCalendar(date, 60_000)
  const actions = useCalendarActions()

  useEffect(() => { document.title = 'Calendar · Northstar Workspace' }, [])

  const goTo = (day: Date) => setSearch({ date: dayKey(day) }, { replace: true })
  const changeView = (next: View) => { setView(next); localStorage.setItem(viewKey, next) }
  const step = (by: number) => goTo(view === 'month' ? addMonths(date, by) : addDays(date, view === 'week' ? by * 7 : by))
  const pickDay = (day: Date) => { changeView('day'); goTo(day) }
  const create = (start: Date, end: Date, allDay = false) => setOpen({ item: null, draft: newDraft(start, end, { allDay }) })

  function createNext(extra: Partial<EventDraft> = {}) {
    const today = dayKey(date) === dayKey(now)
    const start = atMinutes(date, today ? Math.min(now.getHours() + 1, 23) * 60 : 9 * 60)
    setOpen({ item: null, draft: newDraft(start, new Date(start.getTime() + 3_600_000), extra) })
  }

  // Search results, notifications and reminders open an event by link. Other tools open a new event with a file attached.
  const eventId = search.get('event')
  const wantsNew = search.get('new')
  useEffect(() => {
    if (wantsNew) {
      const type = search.get('type')
      const id = search.get('file')
      const title = search.get('title') || 'Untitled'
      if (editable) createNext(type && id && type in fileTypes ? { title, link: { type: type as keyof typeof fileTypes, id, title } } : {})
      goTo(date)
      return
    }
    if (!eventId) return
    let active = true
    const wanted = parseDay(search.get('date'))
    api<{ event: CalendarEvent }>(`/calendar/events/${eventId}`).then(({ event }) => {
      if (!active) return
      const { start } = eventTimes(event)
      const from = wanted ?? (event.repeat === 'none' ? startOfDay(start) : startOfDay(new Date(Math.max(start.getTime(), Date.now()))))
      // A repeating event opens on its next day, or its first one when the series is over.
      const next = occurrencesBetween([event], from, addDays(from, 32))[0] ?? occurrencesBetween([event], startOfDay(start), addDays(start, 32))[0]
      if (next) setOpen({ item: next, draft: null })
      goTo(next ? startOfDay(next.start) : from)
    }).catch(() => {
      if (!active) return
      toast.push({ title: 'This event is no longer available', tone: 'error' })
      goTo(date)
    })
    return () => { active = false }
  }, [eventId, wantsNew]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || document.querySelector('[aria-modal="true"]')) return
      if ((event.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return
      const key = event.key.toLowerCase()
      if (key === 't') goTo(new Date())
      else if (key === 'd' || key === 'w' || key === 'm') changeView(key === 'd' ? 'day' : key === 'w' ? 'week' : 'month')
      else if (key === 'n' && editable) { event.preventDefault(); createNext() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const visible = view === 'day' ? [date] : daysFrom(startOfWeek(date), 7)
  const openItem = (item: Occurrence) => setOpen({ item, draft: null })

  return (
    <div data-tool="calendar" className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-5 py-4">
          <h1 className="mr-auto font-display text-3xl font-bold leading-none"><span className="sr-only">Calendar, </span>{heading(view, date)}</h1>
          <div className="flex items-center">
            <Button variant="secondary" size="sm" title="Today (T)" onClick={() => goTo(new Date())}>Today</Button>
            <IconButton label={`Previous ${view}`} onClick={() => step(-1)}><ChevronLeft className="size-5" /></IconButton>
            <IconButton label={`Next ${view}`} onClick={() => step(1)}><ChevronRight className="size-5" /></IconButton>
          </div>
          <Segmented label="Calendar view" value={view} onChange={changeView} options={views} />
          {editable && <Button title="New event (N)" onClick={() => createNext()}><Plus className="size-4" />New event</Button>}
        </header>
        {query.isError && !query.data ? <ErrorState retry={() => void query.refetch()} /> : view === 'month' ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <MonthGrid days={days} month={date.getMonth()} items={occurrences} now={now} canCreate={editable} onCreate={(day) => create(atMinutes(day, 540), atMinutes(day, 600))} onOpen={openItem} onPickDay={pickDay} />
          </div>
        ) : (
          <TimeGrid key={view} days={visible} items={occurrences} now={now} canCreate={editable} onCreate={create} onOpen={openItem} onPickDay={pickDay} onMove={(item, start, end) => actions.move.mutate({ id: item.event.id, start, end })} />
        )}
      </div>
      <Planner date={date} now={now} items={occurrences} editable={editable} onDate={goTo} onToggle={(item) => actions.toggleDone.mutate(item)} onOpen={openItem} onAdd={(draft) => actions.create.mutateAsync(draft)} />
      {open && <EventDialog item={open.item} draft={open.draft} onClose={() => setOpen(null)} />}
    </div>
  )
}
