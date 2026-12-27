import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui'
import { useToast } from '../../core/toast'
import { formatTime } from './dates'
import { useCalendar } from './data'
import { useNow } from './useNow'

const storageKey = 'northstar-reminded'
function reminded(): string[] {
  try { const value: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? '[]'); return Array.isArray(value) ? value : [] } catch { return [] }
}

/** Shows each reminder once per tab, on whichever page is open. */
export function Reminders() {
  const now = useNow()
  const toast = useToast()
  const navigate = useNavigate()
  const { occurrences } = useCalendar(now, 120_000)
  useEffect(() => {
    const seen = reminded()
    for (const { event, day, start, done } of occurrences) {
      if (event.allDay || event.reminderMinutes === null || done) continue
      const wait = start.getTime() - now.getTime()
      const key = `${event.id}:${start.toISOString()}`
      // One extra minute, so a reminder for the start itself is not missed between checks.
      if (wait > event.reminderMinutes * 60_000 || wait <= -60_000 || seen.includes(key)) continue
      seen.push(key)
      sessionStorage.setItem(storageKey, JSON.stringify(seen.slice(-100)))
      const id = toast.push({
        title: event.title,
        description: wait <= 0 ? 'Starting now' : `Starts at ${formatTime(start)}`,
        duration: 30_000,
        action: <Button size="xs" variant="secondary" onClick={() => { toast.dismiss(id); navigate(`/calendar?event=${event.id}&date=${day}`) }}>View event</Button>,
      })
    }
  }, [now, occurrences]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}
