import { lazy } from 'react'
import { Table2 } from 'lucide-react'
import type { AppManifest } from '../types'

export const spreadsheetsManifest: AppManifest = {
  id: 'spreadsheets',
  label: 'Spreadsheets',
  description: 'Build budgets, schedules, and structured tables with live formulas.',
  icon: Table2,
  path: '/spreadsheets',
  roles: ['admin', 'editor', 'viewer'],
  routes: [
    {
      id: 'spreadsheets-library',
      path: 'spreadsheets/*',
      loadingLabel: 'Loading spreadsheets',
      Page: lazy(() => import('./SpreadsheetsPage')),
    },
    {
      id: 'spreadsheet-editor',
      path: 'spreadsheets/:sheetId/edit',
      loadingLabel: 'Opening spreadsheet',
      Page: lazy(() => import('./SpreadsheetEditorPage')),
    },
  ],
  commands: [
    {
      id: 'open-spreadsheets',
      label: 'Open Spreadsheets',
      path: '/spreadsheets',
      keywords: ['sheets', 'grid', 'table', 'formulas', 'budget'],
    },
  ],
}
