import { useState, type FormEvent, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Check, Trash2, X } from 'lucide-react'
import { api } from '../../core/api'
import { useAuth } from '../../core/auth'
import type { NoteColor, User } from '../../core/types'
import { Avatar, Button, IconButton, Input, LoadingState, Modal, Select, ToolIcon } from '../../components/ui'
import { cn } from '../../lib/utils'
import { addDays, dayKey, eventTimes, formatDay, formatRange, parseDay, repeatLabels, timeKey, type EventLink, type LinkType, type Occurrence, type Repeat } from './dates'
import { useCalendarActions, type EventDraft } from './data'
import { fileTypes } from './files'

const colors: NoteColor[] = ['blue', 'green', 'yellow', 'orange', 'pink', 'purple', 'gray']
const reminders: Array<[string, string]> = [['', 'No reminder'], ['0', 'When it starts'], ['5', '5 minutes before'], ['10', '10 minutes before'], ['30', '30 minutes before'], ['60', '1 hour before'], ['1440', '1 day before']]

function draftOf({ event }: Occurrence): EventDraft {
  const { start, end } = eventTimes(event)
  return {
    title: event.title, notes: event.notes, start, end: event.allDay ? addDays(end, -1) : end, allDay: event.allDay, color: event.color, repeat: event.repeat,
    repeatUntil: event.repeatUntil, reminderMinutes: event.reminderMinutes, attendees: event.attendees, link: event.link,
  }
}

export function EventDialog({ item, draft: initial, onClose }: { item: Occurrence | null; draft: EventDraft | null; onClose: () => void }) {
  if (item && !item.event.canEdit) return <EventDetails item={item} onClose={onClose} />
  const draft = item ? draftOf(item) : initial
  return draft && <EventForm item={item} initial={draft} onClose={onClose} />
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div role="group" aria-label={label} className="grid gap-1.5"><span className="text-sm font-medium">{label}</span>{children}</div>
}

function EventForm({ item, initial, onClose }: { item: Occurrence | null; initial: EventDraft; onClose: () => void }) {
  const [draft, setDraft] = useState(initial)
  const [error, setError] = useState('')
  const actions = useCalendarActions()
  const set = (value: Partial<EventDraft>) => { setError(''); setDraft((current) => ({ ...current, ...value })) }
  const saving = actions.create.isPending || actions.update.isPending
  const repeats = item && item.event.repeat !== 'none'

  /** Moving the start keeps the length, as in other calendars. */
  function setStart(day: string, time = timeKey(draft.start)) {
    const start = join(day, time)
    if (start) set({ start, end: draft.allDay ? addDays(draft.end, daysBetween(draft.start, start)) : new Date(start.getTime() + draft.end.getTime() - draft.start.getTime()) })
  }
  function setEnd(day: string, time = timeKey(draft.end)) {
    const end = join(day, time)
    if (end) set({ end })
  }
  function setAllDay(allDay: boolean) {
    const hour = new Date(draft.start.getFullYear(), draft.start.getMonth(), draft.start.getDate(), 9)
    set(allDay
      ? { allDay, start: parseDay(dayKey(draft.start))!, end: parseDay(dayKey(draft.end))!, reminderMinutes: null }
      : { allDay, start: hour, end: new Date(hour.getTime() + 3_600_000) })
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!draft.title.trim()) return setError('Add a title.')
    if (draft.allDay ? draft.end < draft.start : draft.end <= draft.start) return setError('The event must end after it starts.')
    if (draft.repeat !== 'none' && draft.end.getTime() - draft.start.getTime() > (draft.allDay ? 0 : 86_400_000)) return setError('A repeating event can last up to one day.')
    if (draft.repeat !== 'none' && draft.repeatUntil && draft.repeatUntil < dayKey(draft.start)) return setError('The repeat must end after the event starts.')
    try {
      const body = { ...draft, title: draft.title.trim() }
      if (item) await actions.update.mutateAsync({ id: item.event.id, draft: body })
      else await actions.create.mutateAsync(body)
      onClose()
    } catch { /* The action shows the error and the form stays open. */ }
  }

  const dateInput = 'w-auto min-w-0 flex-1'
  return (
    <Modal open onClose={onClose} size="lg" title={item ? 'Edit event' : 'New event'} description={repeats ? `${formatDay(item.start)}. ${repeatLabels[item.event.repeat]}; changes apply to every day.` : undefined}>
      <form onSubmit={save} data-tool="calendar">
        <Input value={draft.title} onChange={(event) => set({ title: event.target.value })} maxLength={150} aria-label="Event title" placeholder="What are you planning?" className="h-12 font-display text-lg font-semibold" />
        <div className="mt-5 grid gap-x-8 gap-y-5 md:grid-cols-2">
          <div className="space-y-5">
            <Row label="Starts">
              <div className="flex gap-2">
                <Input type="date" required aria-label="Start date" className={dateInput} value={dayKey(draft.start)} onChange={(event) => setStart(event.target.value)} />
                {!draft.allDay && <Input type="time" required aria-label="Start time" className={dateInput} value={timeKey(draft.start)} onChange={(event) => setStart(dayKey(draft.start), event.target.value)} />}
              </div>
            </Row>
            <Row label="Ends">
              <div className="flex gap-2">
                <Input type="date" required aria-label="End date" className={dateInput} value={dayKey(draft.end)} onChange={(event) => setEnd(event.target.value)} />
                {!draft.allDay && <Input type="time" required aria-label="End time" className={dateInput} value={timeKey(draft.end)} onChange={(event) => setEnd(dayKey(draft.end), event.target.value)} />}
              </div>
            </Row>
            <label className="flex w-fit items-center gap-2.5 text-sm font-medium">
              <input type="checkbox" className="size-4 accent-[var(--tool)]" checked={draft.allDay} onChange={(event) => setAllDay(event.target.checked)} />All day
            </label>
            <Row label="Repeat">
              <div className="flex flex-wrap items-center gap-2">
                <Select aria-label="Repeat" className="min-w-0 flex-1" value={draft.repeat} onChange={(event) => set({ repeat: event.target.value as Repeat, ...(event.target.value === 'none' && { repeatUntil: null }) })}>
                  {Object.entries(repeatLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Select>
                {draft.repeat !== 'none' && <label className="flex items-center gap-2 text-sm text-muted">until<Input type="date" aria-label="Repeat until" className="w-auto" value={draft.repeatUntil ?? ''} onChange={(event) => set({ repeatUntil: event.target.value || null })} /></label>}
              </div>
            </Row>
            {!draft.allDay && (
              <Row label="Reminder">
                <Select aria-label="Reminder" value={draft.reminderMinutes ?? ''} onChange={(event) => set({ reminderMinutes: event.target.value === '' ? null : Number(event.target.value) })}>
                  {reminders.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Select>
              </Row>
            )}
          </div>
          <div className="space-y-5">
            <Row label="Color">
              <div className="flex gap-2">
                {colors.map((color) => (
                  <button key={color} type="button" aria-label={`Color ${color}`} aria-pressed={draft.color === color} onClick={() => set({ color })} style={{ background: `var(--note-${color})` }}
                    className={cn('grid size-8 place-items-center rounded-lg text-[#211447] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand', draft.color === color && 'ring-2 ring-ink')}>
                    {draft.color === color && <Check className="size-4" strokeWidth={3} />}
                  </button>
                ))}
              </div>
            </Row>
            <Row label="File"><FilePicker value={draft.link} onChange={(link) => set({ link })} /></Row>
            <Row label="People"><PeoplePicker value={draft.attendees} onChange={(attendees) => set({ attendees })} /></Row>
            <Row label="Notes">
              <textarea aria-label="Notes" rows={4} maxLength={2000} value={draft.notes} onChange={(event) => set({ notes: event.target.value })}
                className="w-full resize-y rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20" />
            </Row>
          </div>
        </div>
        {error && <p role="alert" className="mt-5 text-sm font-medium text-danger">{error}</p>}
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          {item && (
            <>
              <Button variant="ghost" onClick={() => { actions.toggleDone.mutate(item); onClose() }}><Check className="size-4" />{item.done ? 'Mark not done' : 'Mark done'}</Button>
              {repeats && <Button variant="ghost" onClick={() => { actions.skip.mutate(item); onClose() }}>Remove this day</Button>}
              <Button variant="ghost" className="text-danger hover:text-danger" onClick={() => { actions.remove.mutate(item.event); onClose() }}><Trash2 className="size-4" />{repeats ? 'Delete all' : 'Delete'}</Button>
            </>
          )}
          <Button type="submit" className="ml-auto" loading={saving}>{item ? 'Save changes' : 'Add event'}</Button>
        </div>
      </form>
    </Modal>
  )
}

const join = (day: string, time: string) => {
  const date = parseDay(day)
  const [hours, minutes] = time.split(':').map(Number)
  if (!date || !Number.isInteger(hours) || !Number.isInteger(minutes)) return null
  date.setHours(hours, minutes)
  return date
}
const daysBetween = (from: Date, to: Date) => Math.round((parseDay(dayKey(to))!.getTime() - parseDay(dayKey(from))!.getTime()) / 86_400_000)

function PeoplePicker({ value, onChange }: { value: User[]; onChange: (people: User[]) => void }) {
  const { user } = useAuth()
  const [query, setQuery] = useState('')
  const directory = useQuery({
    queryKey: ['directory', 'calendar', query.trim()],
    queryFn: () => api<{ items: User[] }>(`/directory/users?search=${encodeURIComponent(query.trim())}`),
    enabled: query.trim().length > 0,
  })
  const found = directory.data?.items.filter((person) => person.id !== user?.id && !value.some((added) => added.id === person.id)) ?? []
  return (
    <div className="space-y-2">
      <Input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Invite people" placeholder="Invite by name or email" onKeyDown={keepForm} />
      {query.trim() && (
        <Results loading={directory.isLoading} empty="Nobody found" items={found.map((person) => ({
          id: person.id, title: person.displayName, icon: <Avatar name={person.displayName} src={person.avatarUrl} className="size-7" />,
          pick: () => { onChange([...value, person]); setQuery('') },
        }))} />
      )}
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((person) => (
            <li key={person.id} className="flex items-center gap-1.5 rounded-full bg-[var(--tool-soft)] py-0.5 pl-3 pr-1 text-sm">
              {person.displayName}
              <IconButton label={`Remove ${person.displayName}`} size="icon-sm" className="size-6 rounded-full" onClick={() => onChange(value.filter((other) => other.id !== person.id))}><X className="size-3.5" /></IconButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function FilePicker({ value, onChange }: { value: EventLink | null; onChange: (link: EventLink | null) => void }) {
  const [query, setQuery] = useState('')
  const files = useQuery({
    queryKey: ['search', 'calendar', query.trim()],
    queryFn: () => api<{ items: Array<{ type: LinkType; id: string; title?: string; excerpt: string }> }>(`/search?${new URLSearchParams({ q: query.trim(), types: 'document,whiteboard,spreadsheet,note', limit: '8' })}`),
    enabled: !value && query.trim().length > 0,
  })
  if (value) {
    return <div className="flex items-center gap-1"><FileLink link={value} /><IconButton label="Remove file" onClick={() => onChange(null)}><X className="size-4" /></IconButton></div>
  }
  return (
    <div className="space-y-2">
      <Input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Attach a file" placeholder="Search your files" onKeyDown={keepForm} />
      {query.trim() && (
        <Results loading={files.isLoading} empty="No files found" items={(files.data?.items ?? []).map((file) => {
          const title = file.title || file.excerpt.slice(0, 80) || 'Untitled'
          const type = fileTypes[file.type]
          return { id: file.id, title, icon: <ToolIcon tool={type.tool} icon={type.icon} size="sm" />, pick: () => { onChange({ type: file.type, id: file.id, title }); setQuery('') } }
        })} />
      )}
    </div>
  )
}

/** Enter in a search box should not save the whole event. */
const keepForm = (event: React.KeyboardEvent) => { if (event.key === 'Enter') event.preventDefault() }

function Results({ loading, empty, items }: { loading: boolean; empty: string; items: Array<{ id: string; title: string; icon: ReactNode; pick: () => void }> }) {
  if (loading) return <LoadingState />
  return (
    <div className="max-h-44 overflow-auto rounded-xl border border-line p-1">
      {items.length ? items.map((entry) => (
        <button key={entry.id} type="button" onClick={entry.pick} className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left text-sm hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
          {entry.icon}<span className="truncate">{entry.title}</span>
        </button>
      )) : <p className="p-2 text-sm text-muted">{empty}</p>}
    </div>
  )
}

function FileLink({ link }: { link: EventLink }) {
  const type = fileTypes[link.type]
  return (
    <Link to={type.path(link.id)} aria-label={`Open ${link.title}`} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-line p-2 text-sm font-medium hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
      <ToolIcon tool={type.tool} icon={type.icon} size="sm" /><span className="truncate">{link.title}</span>
    </Link>
  )
}

function EventDetails({ item, onClose }: { item: Occurrence; onClose: () => void }) {
  const { user } = useAuth()
  const { leave } = useCalendarActions()
  const { event } = item
  const invited = event.attendees.some((person) => person.id === user?.id)
  return (
    <Modal open onClose={onClose} title={event.title} description={`${formatDay(item.start)}, ${formatRange(item).toLowerCase()}`}>
      <div data-tool="calendar" className="space-y-4 text-sm">
        {event.repeat !== 'none' && <p className="text-muted">{repeatLabels[event.repeat]}</p>}
        {event.notes && <p className="whitespace-pre-wrap leading-6">{event.notes}</p>}
        {event.link && <FileLink link={event.link} />}
        <ul className="space-y-2" aria-label="People">
          {[event.owner, ...event.attendees].map((person, index) => person && (
            <li key={person.id} className="flex items-center gap-2.5"><Avatar name={person.displayName} src={person.avatarUrl} />{person.displayName}{index === 0 && <span className="text-muted">organizer</span>}</li>
          ))}
        </ul>
        {invited && <Button variant="secondary" loading={leave.isPending} onClick={() => leave.mutate(event, { onSuccess: onClose })}>Remove from my calendar</Button>}
      </div>
    </Modal>
  )
}
