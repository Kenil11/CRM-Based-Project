import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useAuth } from '../../core/auth'
import { canCreate } from '../../core/types'
import { Card, Skeleton } from '../../components/ui'
import { onDay, startOfDay } from './dates'
import { useCalendar, useCalendarActions } from './data'
import { AgendaList } from './Planner'
import { useNow } from './useNow'

/** Today's plan on the home page. */
export function Today() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const now = useNow()
  const { query, occurrences } = useCalendar(now)
  const { toggleDone } = useCalendarActions()
  const items = onDay(occurrences, startOfDay(now))
  return (
    <section aria-labelledby="today-plan" data-tool="calendar">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="today-plan" className="font-display text-2xl font-semibold">Today</h2>
        <Link to="/calendar" className="rounded text-sm font-medium text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">Open planner</Link>
      </div>
      <Card className="mt-4 p-4">
        {query.isLoading ? <Skeleton className="h-20" /> : query.isError && !query.data ? <p className="text-sm text-muted">Could not load today’s plan.</p> : items.length ? (
          <AgendaList items={items} onToggle={(item) => toggleDone.mutate(item)} onOpen={(item) => navigate(`/calendar?event=${item.event.id}&date=${item.day}`)} />
        ) : <p className="text-sm leading-6 text-muted">Nothing planned today.</p>}
        {canCreate(user) && (
          <button type="button" onClick={() => navigate('/calendar?new=1')} className="mt-2 flex items-center gap-3 rounded-lg text-sm font-medium text-[var(--tool-ink)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
            <span className="grid size-6 place-items-center rounded-lg bg-[var(--tool-soft)]"><Plus className="size-4" /></span>Plan something
          </button>
        )}
      </Card>
    </section>
  )
}
