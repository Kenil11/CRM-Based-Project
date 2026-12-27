import { FileText, PenTool, StickyNote, Table2, type LucideIcon } from 'lucide-react'
import type { ToolId } from '../../components/ui'
import type { LinkType } from './dates'

export const fileTypes: Record<LinkType, { tool: ToolId; icon: LucideIcon; label: string; path: (id: string) => string }> = {
  document: { tool: 'documents', icon: FileText, label: 'Document', path: (id) => `/documents/${id}/edit` },
  whiteboard: { tool: 'whiteboards', icon: PenTool, label: 'Whiteboard', path: (id) => `/whiteboards/${id}/edit` },
  spreadsheet: { tool: 'spreadsheets', icon: Table2, label: 'Spreadsheet', path: (id) => `/spreadsheets/${id}/edit` },
  note: { tool: 'notes', icon: StickyNote, label: 'Sticky note', path: (id) => `/notes?open=${id}` },
}
