import { lazy } from 'react'
import { Keyboard } from 'lucide-react'
import type { AppManifest } from '../types'

export const typingManifest: AppManifest = {
  id: 'typing',
  label: 'Typing Test',
  description: 'Practice your typing or race your teammates.',
  icon: Keyboard,
  path: '/typing',
  roles: ['admin', 'editor', 'viewer'],
  routes: [
    {
      id: 'typing-test',
      path: 'typing/*',
      loadingLabel: 'Loading typing test',
      Page: lazy(() => import('./TypingPage')),
    },
  ],
  commands: [
    {
      id: 'open-typing',
      label: 'Open Typing Test',
      path: '/typing',
      keywords: ['typing', 'practice', 'race', 'wpm'],
    },
  ],
}
