import { useEffect, useState, type FormEvent } from 'react'
import { Check, ChevronLeft, ChevronRight, Plus, Repeat2 } from 'lucide-react'
import { IconButton, Input } from '../../components/ui'
import { cn } from '../../lib/utils'
import { addMonths, atMinutes, dayKey, formatDay, formatRange, monthDays, onDay, parseTask, type Occurrence } from './dates'
import { newDraft, type EventDraft } from './data'
import { fileTypes } from './files'

export function DoneButton({ item, onToggle }: { item: Occurrence; onToggle: (item: Occurrence) => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={item.done}
      aria-label={`${item.event.title} done`}
      disabled={!item.event.canEdit}
      onClick={() => onToggle(item)}
      style={{ background: item.done ? 'var(--tool)' : `var(--note-${item.event.color})` }}
      className="grid size-6 shrink-0 place-items-center rounded-lg text-white ring-1 ring-inset ring-black/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-default"
    >
      {item.done && <Check className="size-4" strokeWidth={3} />}
    </button>
  )
}

export function AgendaList({ items, onToggle, onOpen }: { items: Occurrence[]; onToggle: (item: Occurrence) => void; onOpen: (item: Occurrence) => void }) {
  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const FileIcon = item.event.link && fileTypes[item.event.link.type].icon
        return (
          <li key={`${item.event.id}-${item.day}`} className="flex items-start gap-3 rounded-xl py-1.5">
            <DoneButton item={item} onToggle={onToggle} />
            <button type="button" onClick={() => onOpen(item)} className="min-w-0 flex-1 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
              <span className={cn('block truncate text-sm font-semibold hover:underline', item.done && 'text-muted line-through')}>{item.event.title}</span>
              <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                {formatRange(item)}
                {item.event.repeat !== 'none' && <Repeat2 className="size-3.5" aria-label="Repeats" />}
                {FileIcon && <FileIcon className="size-3.5" aria-label="File attached" />}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export function Planner({ date, now, items, editable, onDate, onToggle, onOpen, onAdd }: {
  date: Date
  now: Date
  items: Occurrence[]
  editable: boolean
  onDate: (date: Date) => void
  onToggle: (item: Occurrence) => void
  onOpen: (item: Occurrence) => void
  onAdd: (draft: EventDraft) => Promise<unknown>
}) {
  const [text, setText] = useState('')
  const agenda = onDay(items, date)
  const done = agenda.filter((item) => item.done).length

  async function add(event: FormEvent) {
    event.preventDefault()
    const { title, minutes } = parseTask(text)
    if (!title) return
    const start = atMinutes(date, minutes ?? 0)
    try {
      await onAdd(newDraft(start, minutes === null ? date : new Date(start.getTime() + 3_600_000), { title: title.slice(0, 150), allDay: minutes === null }))
      setText('')
    } catch { /* The action already shows the error, and the text stays for another try. */ }
  }

  return (
    <aside className="hidden w-72 shrink-0 flex-col gap-6 overflow-y-auto border-l border-line px-5 py-5 lg:flex" aria-label="Daily planner">
      <MiniMonth date={date} now={now} items={items} onDate={onDate} />
      <section aria-labelledby="planner-day" className="flex flex-col">
        <h2 id="planner-day" className="font-display text-xl font-semibold leading-tight">{formatDay(date)}</h2>
        {agenda.length > 0 && (
          <div className="mt-2 flex items-center gap-3 text-xs text-muted">
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-[var(--tool)] transition-[width] duration-300" style={{ width: `${(done / agenda.length) * 100}%` }} /></span>
            {done} of {agenda.length} done
          </div>
        )}
        {editable && (
          <form onSubmit={add} className="relative mt-4">
            <Input value={text} onChange={(event) => setText(event.target.value)} maxLength={170} aria-label="Add a task to this day" placeholder="3pm Call Maya" className="pr-11" />
            <IconButton type="submit" label="Add task" size="icon-sm" disabled={!text.trim()} className="absolute right-1.5 top-1.5"><Plus className="size-4" /></IconButton>
          </form>
        )}
        <div className="mt-3">
          {agenda.length ? <AgendaList items={agenda} onToggle={onToggle} onOpen={onOpen} /> : (
            <p className="text-sm leading-6 text-muted">{editable ? 'Nothing planned. Type a task with a time, or drag across the hours to block out time.' : 'Nothing planned.'}</p>
          )}
        </div>
      </section>
    </aside>
  )
}

function MiniMonth({ date, now, items, onDate }: { date: Date; now: Date; items: Occurrence[]; onDate: (date: Date) => void }) {
  const [month, setMonth] = useState(date)
  const key = dayKey(date)
  useEffect(() => setMonth(date), [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const days = monthDays(month)
  return (
    <section aria-label="Choose a day">
      <div className="mb-1 flex items-center justify-between">
        <p className="font-display font-semibold">{month.toLocaleDateString([], { month: 'long', year: 'numeric' })}</p>
        <div className="flex">
          <IconButton label="Previous month in day picker" size="icon-sm" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft className="size-4" /></IconButton>
          <IconButton label="Next month in day picker" size="icon-sm" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight className="size-4" /></IconButton>
        </div>
      </div>
      <div className="grid grid-cols-7 justify-items-center gap-y-0.5 text-xs">
        {days.slice(0, 7).map((day) => <span key={dayKey(day)} aria-hidden="true" className="py-1 text-muted">{day.toLocaleDateString([], { weekday: 'narrow' })}</span>)}
        {days.map((day) => {
          const selected = dayKey(day) === key
          return (
            <button
              key={dayKey(day)}
              type="button"
              aria-label={`Go to ${formatDay(day)}`}
              aria-pressed={selected}
              onClick={() => onDate(day)}
              className={cn(
                'relative grid size-8 place-items-center rounded-full tabular-nums hover:bg-[var(--tool-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand',
                day.getMonth() !== month.getMonth() && 'text-muted',
                dayKey(day) === dayKey(now) && 'font-bold text-[var(--tool-ink)]',
                selected && 'bg-[var(--tool)] font-bold text-[var(--tool-on)] hover:bg-[var(--tool)]',
              )}
            >
              {day.getDate()}
              {!selected && onDay(items, day).length > 0 && <span className="absolute bottom-0.5 size-1 rounded-full bg-[var(--tool)]" />}
            </button>
          )
        })}
      </div>
    </section>
  )
}
