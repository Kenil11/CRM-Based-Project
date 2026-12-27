import { calendarManifest } from './calendar'
import { documentsManifest } from './documents'
import { notesManifest } from './notes'
import { spreadsheetsManifest } from './spreadsheets'
import { whiteboardsManifest } from './whiteboards'
import { typingManifest } from './typing'
import type { AppManifest } from './types'

// The registry is the shell's only app integration point. A future app adds
// one manifest import and one entry here; routes and commands stay app-owned.
export const appModules: AppManifest[] = [calendarManifest, documentsManifest, notesManifest, spreadsheetsManifest, whiteboardsManifest, typingManifest]
