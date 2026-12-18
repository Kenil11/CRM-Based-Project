import { lazy } from 'react'
import { FileText } from 'lucide-react'
import type { AppManifest } from '../types'

export const documentsManifest: AppManifest = {
  id: 'documents',
  label: 'Documents',
  description: 'Create, review, and co-edit team documents.',
  icon: FileText,
  path: '/documents',
  roles: ['admin', 'editor', 'viewer'],
  routes: [
    {
      id: 'documents-library',
      path: 'documents/*',
      loadingLabel: 'Loading documents',
      Page: lazy(() => import('./DocumentsPage'))
    },
    {
      id: 'document-editor',
      path: 'documents/:documentId/edit',
      loadingLabel: 'Opening document',
      Page: lazy(() => import('./DocumentEditorPage'))
    }
  ],
  commands: [
    {
      id: 'open-documents',
      label: 'Open Documents',
      path: '/documents',
      keywords: ['write', 'editor', 'files']
    }
  ]
}
