import { cn } from '../../lib/utils'
import { dayKey, formatDay, formatRange, formatTime, onDay, type Occurrence } from './dates'

export function MonthGrid({ days, month, items, now, canCreate, onCreate, onOpen, onPickDay }: {
  days: Date[]
  month: number
  items: Occurrence[]
  now: Date
  canCreate: boolean
  onCreate: (day: Date) => void
  onOpen: (item: Occurrence) => void
  onPickDay: (day: Date) => void
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid shrink-0 grid-cols-7 border-b border-line">
        {days.slice(0, 7).map((day) => <span key={dayKey(day)} className="py-2 text-center text-xs font-medium text-muted">{day.toLocaleDateString([], { weekday: 'short' })}</span>)}
      </div>
      <div className="grid min-h-[34rem] flex-1 grid-cols-7 grid-rows-6">
        {days.map((day) => {
          const list = onDay(items, day)
          const shown = list.length > 3 ? list.slice(0, 2) : list
          return (
            <div
              key={dayKey(day)}
              data-day={dayKey(day)}
              onClick={(event) => { if (canCreate && event.target === event.currentTarget) onCreate(day) }}
              className={cn('min-w-0 space-y-0.5 overflow-hidden border-b border-r border-line p-1', day.getMonth() !== month && 'bg-line/25', canCreate && 'cursor-cell')}
            >
              <button
                type="button"
                onClick={() => onPickDay(day)}
                aria-label={`Open ${formatDay(day)}`}
                aria-current={dayKey(day) === dayKey(now) ? 'date' : undefined}
                className={cn(
                  'grid size-6 place-items-center rounded-full text-xs font-semibold hover:bg-[var(--tool-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand',
                  day.getMonth() !== month && 'text-muted',
                  dayKey(day) === dayKey(now) && 'bg-[var(--tool)] text-[var(--tool-on)] hover:bg-[var(--tool)]',
                )}
              >{day.getDate()}</button>
              {shown.map((item) => (
                <button
                  key={`${item.event.id}-${item.day}`}
                  type="button"
                  className="cal-chip"
                  data-done={item.done}
                  aria-label={`${item.event.title}, ${formatRange(item)}${item.done ? ', done' : ''}`}
                  style={{ background: `var(--note-${item.event.color})` }}
                  onClick={() => onOpen(item)}
                >
                  {!item.event.allDay && <span className="mr-1 tabular-nums opacity-80">{formatTime(item.start)}</span>}
                  <span className="cal-title font-semibold">{item.event.title}</span>
                </button>
              ))}
              {list.length > shown.length && (
                <button type="button" onClick={() => onPickDay(day)} className="block w-full truncate rounded px-1.5 text-left text-[11px] font-semibold text-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                  {list.length - shown.length} more
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
