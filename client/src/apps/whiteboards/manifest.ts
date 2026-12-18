import { lazy } from 'react'
import { PenTool } from 'lucide-react'
import type { AppManifest } from '../types'

export const whiteboardsManifest: AppManifest = {
  id: 'whiteboards',
  label: 'Whiteboards',
  description: 'Multi-page digital ink notebooks and collaborative sketching boards.',
  icon: PenTool,
  path: '/whiteboards',
  roles: ['admin', 'editor', 'viewer'],
  routes: [
    {
      id: 'whiteboards-library',
      path: 'whiteboards/*',
      loadingLabel: 'Loading whiteboards',
      Page: lazy(() => import('./WhiteboardsPage')),
    },
    {
      id: 'whiteboard-editor',
      path: 'whiteboards/:boardId/edit',
      loadingLabel: 'Opening whiteboard',
      Page: lazy(() => import('./WhiteboardEditorPage')),
    },
  ],
  commands: [
    {
      id: 'open-whiteboards',
      label: 'Open Whiteboards',
      path: '/whiteboards',
      keywords: ['ink', 'draw', 'pen', 'stylus', 'nebo', 'sketch', 'tablet'],
    },
  ],
}
