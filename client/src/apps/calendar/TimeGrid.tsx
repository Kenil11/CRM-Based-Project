import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { cn } from '../../lib/utils'
import { addDays, atMinutes, dayKey, formatDay, formatRange, formatTime, layoutDay, minutesOf, onDay, type Occurrence } from './dates'

const step = 15
const snap = (minutes: number) => Math.round(minutes / step) * step

interface Drag { mode: 'create' | 'move' | 'resize'; item: Occurrence | null; start: Date; end: Date }

export function TimeGrid({ days, items, now, canCreate, onCreate, onOpen, onMove, onPickDay }: {
  days: Date[]
  items: Occurrence[]
  now: Date
  canCreate: boolean
  onCreate: (start: Date, end: Date, allDay?: boolean) => void
  onOpen: (item: Occurrence) => void
  onMove: (item: Occurrence, start: Date, end: Date) => void
  onPickDay: (day: Date) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const columns = useRef<HTMLDivElement>(null)
  const stop = useRef<(() => void) | null>(null)
  const dragged = useRef(false)
  const [drag, setDrag] = useState<Drag | null>(null)
  const today = dayKey(now)
  const timed = items.filter((item) => !item.event.allDay)
  const wholeDay = items.filter((item) => item.event.allDay)
  const single = days.length === 1

  useEffect(() => {
    // Open near the working day, or just before the current hour.
    const hour = Math.max(0, Math.min(now.getHours() - 1, 7, 24))
    const node = scroller.current
    if (node) node.scrollTop = (node.scrollHeight / 24) * (now.getHours() > 15 ? now.getHours() - 6 : hour) - 8
    return () => stop.current?.()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function pointAt(clientX: number, clientY: number) {
    const box = columns.current!.getBoundingClientRect()
    const index = Math.max(0, Math.min(days.length - 1, Math.floor(((clientX - box.left) / box.width) * days.length)))
    const minutes = Math.max(0, Math.min(1440, ((clientY - box.top) / box.height) * 1440))
    return { day: days[index], minutes }
  }

  /** Touch keeps scrolling and tapping; dragging is for a mouse or pen. */
  function begin(event: ReactPointerEvent, mode: Drag['mode'], item: Occurrence | null) {
    dragged.current = false
    if (event.button !== 0 || event.pointerType === 'touch') return
    event.stopPropagation()
    const origin = { x: event.clientX, y: event.clientY, ...pointAt(event.clientX, event.clientY) }
    const grab = item ? atMinutes(origin.day, origin.minutes).getTime() - item.start.getTime() : 0
    let latest: Drag | null = null

    const move = (next: PointerEvent) => {
      if (!latest && Math.hypot(next.clientX - origin.x, next.clientY - origin.y) < 5) return
      dragged.current = true
      const { day, minutes } = pointAt(next.clientX, next.clientY)
      if (mode === 'create') {
        const from = Math.floor(origin.minutes / step) * step
        const to = snap(minutes)
        latest = { mode, item, start: atMinutes(origin.day, Math.min(from, to)), end: atMinutes(origin.day, Math.max(from + step, to)) }
      } else if (mode === 'move' && item) {
        const target = new Date(atMinutes(day, minutes).getTime() - grab)
        const start = atMinutes(target, snap(minutesOf(target)))
        latest = { mode, item, start, end: new Date(start.getTime() + item.end.getTime() - item.start.getTime()) }
      } else if (item) {
        const end = atMinutes(day, snap(minutes))
        latest = { mode, item, start: item.start, end: new Date(Math.max(end.getTime(), item.start.getTime() + step * 60_000)) }
      }
      setDrag(latest)
    }
    const finish = () => {
      stop.current?.()
      if (!latest) return
      if (latest.item) onMove(latest.item, latest.start, latest.end)
      else onCreate(latest.start, latest.end)
    }
    const cancel = (key: KeyboardEvent) => { if (key.key === 'Escape') stop.current?.() }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
    window.addEventListener('keydown', cancel)
    stop.current = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('keydown', cancel)
      stop.current = null
      setDrag(null)
    }
  }

  const template = { gridTemplateColumns: `3.75rem repeat(${days.length}, minmax(0, 1fr))` }

  return (
    <div className="cal-grid flex min-h-0 flex-1 flex-col">
      <div className="grid shrink-0 overflow-hidden border-b border-line pr-2 [scrollbar-gutter:stable]" style={template}>
        <span />
        {days.map((day) => (
          <div key={dayKey(day)} className="px-1 pb-2 pt-3 text-center">
            <button
              type="button"
              onClick={() => onPickDay(day)}
              aria-label={`Open ${formatDay(day)}`}
              aria-current={dayKey(day) === today ? 'date' : undefined}
              className="group inline-flex items-center gap-x-2 rounded-xl px-1.5 py-1 max-lg:flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <span className="text-xs font-medium text-muted">{day.toLocaleDateString([], { weekday: single ? 'long' : 'short' })}</span>
              <span className={cn('grid size-8 place-items-center rounded-full font-display text-lg font-semibold group-hover:bg-[var(--tool-soft)]', dayKey(day) === today && 'bg-[var(--tool)] text-[var(--tool-on)] group-hover:bg-[var(--tool)]')}>{day.getDate()}</span>
            </button>
          </div>
        ))}
        <span className="self-center pr-2 text-right text-[11px] text-muted">All day</span>
        {days.map((day) => (
          <div
            key={dayKey(day)}
            onClick={(event) => { if (canCreate && event.target === event.currentTarget) onCreate(day, day, true) }}
            className="min-h-7 space-y-0.5 border-l border-line px-0.5 pb-1"
          >
            {onDay(wholeDay, day).map((item) => (
              <button key={item.event.id} type="button" className="cal-chip" data-done={item.done} style={{ background: `var(--note-${item.event.color})` }} onClick={() => onOpen(item)}>
                <span className="cal-title font-semibold">{item.event.title}</span>
              </button>
            ))}
          </div>
        ))}
      </div>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto pr-2 [scrollbar-gutter:stable]" tabIndex={0} role="region" aria-label="Hours">
        <div className="relative mt-3 grid" style={{ ...template, height: 'calc(var(--hour) * 24)' }}>
          <div className="relative" aria-hidden="true">
            {Array.from({ length: 24 }, (_, hour) => (
              <span key={hour} className="absolute right-2 -translate-y-1/2 text-[11px] tabular-nums text-muted" style={{ top: `${(hour / 24) * 100}%` }}>{formatTime(atMinutes(days[0], hour * 60))}</span>
            ))}
          </div>
          <div ref={columns} className="relative grid" style={{ gridColumn: '2 / -1', gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
            {Array.from({ length: 24 }, (_, hour) => (
              <span key={hour} className="pointer-events-none absolute inset-x-0 border-t border-line" style={{ top: `${(hour / 24) * 100}%` }} />
            ))}
            {days.map((day) => {
              const lifted = drag?.item
              const visible = onDay(timed.map((item) => lifted && item.event.id === lifted.event.id && item.day === lifted.day ? { ...item, start: drag.start, end: drag.end } : item), day)
              const draft = drag?.mode === 'create' && dayKey(drag.start) === dayKey(day) ? drag : null
              return (
                <div
                  key={dayKey(day)}
                  data-day={dayKey(day)}
                  className={cn('relative border-l border-line', dayKey(day) === today && !single && 'bg-[var(--tool-soft)]/30', canCreate && 'cursor-cell')}
                  onPointerDown={(event) => { if (canCreate && event.target === event.currentTarget) begin(event, 'create', null) }}
                  onClick={(event) => {
                    if (!canCreate || dragged.current || event.target !== event.currentTarget) return
                    const start = atMinutes(day, Math.floor(pointAt(event.clientX, event.clientY).minutes / 30) * 30)
                    onCreate(start, new Date(start.getTime() + 3_600_000))
                  }}
                >
                  {layoutDay(visible, day).map(({ item, top, bottom, column, columns: count }) => {
                    const draggable = item.event.canEdit && item.event.repeat === 'none'
                    const short = bottom - top < 45
                    return (
                      <button
                        key={`${item.event.id}-${item.day}`}
                        type="button"
                        className="cal-event"
                        data-done={item.done}
                        data-short={short}
                        data-draggable={draggable}
                        data-lifted={Boolean(lifted && item.event.id === lifted.event.id)}
                        aria-label={`${item.event.title}, ${formatRange(item)}${item.done ? ', done' : ''}`}
                        style={{
                          top: `${(top / 1440) * 100}%`, height: `${((bottom - top) / 1440) * 100}%`,
                          left: `${(column / count) * 100}%`, width: `calc(${100 / count}% - 4px)`, background: `var(--note-${item.event.color})`,
                        }}
                        onPointerDown={(event) => { if (draggable) begin(event, 'move', item); else dragged.current = false }}
                        onClick={() => { if (!dragged.current) onOpen(item) }}
                      >
                        <span className="cal-title font-semibold">{item.event.title}</span>
                        <span className="opacity-80">{short ? formatTime(item.start) : formatRange(item)}</span>
                        {draggable && item.end <= addDays(day, 1) && <span className="cal-resize" onPointerDown={(event) => begin(event, 'resize', item)} />}
                      </button>
                    )
                  })}
                  {draft && (
                    <div className="cal-event" data-lifted="true" style={{ top: `${(minutesOf(draft.start) / 1440) * 100}%`, height: `${((draft.end.getTime() - draft.start.getTime()) / 86_400_000) * 100}%`, left: 0, right: 4, background: 'var(--note-blue)' }}>
                      {formatTime(draft.start)} – {formatTime(draft.end)}
                    </div>
                  )}
                  {dayKey(day) === today && <div className="cal-now" style={{ top: `${(minutesOf(now) / 1440) * 100}%` }} />}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
