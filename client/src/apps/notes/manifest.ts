import { lazy } from 'react'
import { StickyNote } from 'lucide-react'
import type { AppManifest } from '../types'

export const notesManifest: AppManifest = {
  id: 'notes',
  label: 'Sticky Notes',
  description: 'Capture small ideas and keep them visible.',
  icon: StickyNote,
  path: '/notes',
  roles: ['admin', 'editor', 'viewer'],
  routes: [
    {
      id: 'notes-board',
      path: 'notes/*',
      loadingLabel: 'Loading sticky notes',
      Page: lazy(() => import('./NotesPage'))
    }
  ],
  commands: [
    {
      id: 'open-notes',
      label: 'Open Sticky Notes',
      path: '/notes',
      keywords: ['quick note', 'board', 'ideas']
    }
  ]
}
