export type Role = 'admin' | 'editor' | 'viewer'
export type Permission = 'owner' | 'editor' | 'viewer' | 'admin'
export type PageSize = 'a4' | 'letter'
export type NoteColor = 'yellow' | 'blue' | 'green' | 'pink' | 'purple' | 'orange' | 'gray'

export interface User {
  id: string
  email: string
  displayName: string
  role: Role
  avatarUrl: string | null
  isActive: boolean
}

export interface Share { user: User; permission: 'editor' | 'viewer'; createdAt: string }
export interface PageInfo { nextCursor: string | null; hasNextPage: boolean }
export interface Page<T> { items: T[]; pageInfo: PageInfo }

export interface DocumentSummary {
  id: string
  title: string
  kind?: 'document' | 'whiteboard'
  pageSize: PageSize
  owner: User
  effectivePermission: Permission
  isStarred: boolean
  isDeleted: boolean
  createdAt: string
  updatedAt: string
  lastOpenedAt: string | null
  excerpt: string
  activeCollaboratorCount: number
}

export interface DocumentDetail extends DocumentSummary {
  shares: Share[]
  contentRevision: number
  deletedAt: string | null
}

export interface NoteSummary {
  id: string
  owner: User
  plainText: string
  color: NoteColor
  isPinned: boolean
  rank: string
  revision: number
  effectivePermission: Permission
  imageCount: number
  isDeleted: boolean
  createdAt: string
  updatedAt: string
}

export interface NoteImage { secureUrl: string; publicId: string; width: number; height: number; alt: string }
export interface NoteDetail extends NoteSummary {
  content: Record<string, unknown>
  images: NoteImage[]
  shares: Share[]
  deletedAt: string | null
}

export type CellAlign = 'left' | 'center' | 'right'
export type CellFormat = 'auto' | 'number' | 'currency' | 'percent'

export interface SpreadsheetCell {
  raw: string
  bold?: boolean
  align?: CellAlign
  format?: CellFormat
}

export interface SpreadsheetSummary {
  id: string
  title: string
  owner: User
  effectivePermission: Permission
  columns: number
  rows: number
  cellCount: number
  revision: number
  isStarred: boolean
  isDeleted: boolean
  createdAt: string
  updatedAt: string
}

export interface SpreadsheetDetail extends SpreadsheetSummary {
  cells: Record<string, SpreadsheetCell>
  shares: Share[]
  deletedAt: string | null
}

export interface Notification {
  id: string
  type: 'mention' | 'share'
  actor: User
  resource: { type: 'document' | 'note' | 'spreadsheet' | 'whiteboard' | 'event'; id: string; title: string | null }
  commentThreadId: string | null
  readAt: string | null
  createdAt: string
}

export interface Version {
  id: string
  sequence: number
  kind: 'automatic' | 'named' | 'pre_restore'
  name: string | null
  createdBy: User | null
  createdAt: string
  wordCount: number
  contentHash: string
  restoredFromVersionId: string | null
}

export interface CommentMessage {
  id: string
  author: User
  body: string
  mentionUserIds: string[]
  editedAt: string | null
  deletedAt: string | null
  createdAt: string
  canEdit: boolean
  canDelete: boolean
}

export interface CommentThread {
  id: string
  documentId: string
  anchor: { startRelativePosition: string; endRelativePosition: string; quote: string }
  createdBy: User
  messages: CommentMessage[]
  resolvedAt: string | null
  resolvedBy: User | null
  canResolve: boolean
  createdAt: string
  updatedAt: string
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: Record<string, unknown>; requestId?: string }
}

export const canCreate = (user?: User | null) => user?.role === 'admin' || user?.role === 'editor'
export const canEdit = (permission: Permission, user?: User | null) => user?.role !== 'viewer' && permission !== 'viewer'
export const canOwn = (permission: Permission) => permission === 'owner' || permission === 'admin'
