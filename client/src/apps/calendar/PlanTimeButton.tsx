import { CalendarPlus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../core/auth'
import { canCreate } from '../../core/types'
import { IconButton } from '../../components/ui'
import type { LinkType } from './dates'

/** Opens a new calendar event with this file already attached. */
export function PlanTimeButton({ type, id, title, className, onLeave }: { type: LinkType; id: string; title: string; className?: string; onLeave?: () => void }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  if (!canCreate(user)) return null
  return (
    <IconButton label="Plan time for this" className={className} onClick={() => { onLeave?.(); navigate(`/calendar?${new URLSearchParams({ new: '1', type, file: id, title: title.slice(0, 120) })}`) }}>
      <CalendarPlus className="size-4" />
    </IconButton>
  )
}
