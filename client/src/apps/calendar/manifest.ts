import { lazy } from 'react'
import { CalendarDays } from 'lucide-react'
import type { AppManifest } from '../types'

export const calendarManifest: AppManifest = {
  id: 'calendar',
  label: 'Calendar',
  description: 'Plan your day by the hour and keep files with the work.',
  icon: CalendarDays,
  path: '/calendar',
  roles: ['admin', 'editor', 'viewer'],
  routes: [{ id: 'calendar', path: 'calendar', loadingLabel: 'Loading calendar', Page: lazy(() => import('./CalendarPage')) }],
  commands: [{ id: 'open-calendar', label: 'Open Calendar', path: '/calendar', keywords: ['planner', 'today', 'schedule', 'event', 'task'] }],
}
