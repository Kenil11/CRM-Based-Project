import { useEffect, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Clock3, FileText, PenTool, Plus, StickyNote, Table2, type LucideIcon } from 'lucide-react'
import { api } from '../core/api'
import { useAuth } from '../core/auth'
import { Today } from '../apps/calendar/Today'
import { keys, queryClient } from '../core/query'
import { useToast } from '../core/toast'
import type { DocumentDetail, DocumentSummary, NoteDetail, NoteSummary, SpreadsheetDetail, SpreadsheetSummary } from '../core/types'
import { canCreate } from '../core/types'
import { BoardThumb, Card, DocumentThumb, EmptyState, ErrorState, InteractiveButton, SheetThumb, Skeleton, ToolIcon, type ToolId } from '../components/ui'
import { relativeTime } from '../lib/utils'

interface DashboardData {
  recentDocuments: DocumentSummary[]
  pinnedNotes: NoteSummary[]
  recentSpreadsheets?: SpreadsheetSummary[]
  recentWhiteboards?: DocumentSummary[]
  permissions: { canCreate: boolean }
}

export default function DashboardPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()

  useEffect(() => { document.title = 'Home · Northstar Workspace' }, [])

  const dashboard = useQuery({
    queryKey: keys.dashboard,
    queryFn: () => api<DashboardData>('/dashboard'),
  })

  const createDocument = useMutation({
    mutationFn: () => api<{ document: DocumentDetail }>('/documents', { method: 'POST', body: {} }),
    onSuccess: ({ document }) => {
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      void queryClient.invalidateQueries({ queryKey: ['documents'] })
      navigate(`/documents/${document.id}/edit`)
    },
    onError: (error: Error) => toast.push({ title: 'Could not create document', description: error.message, tone: 'error' }),
  })

  const createWhiteboard = useMutation({
    mutationFn: () => api<{ document: DocumentDetail }>('/whiteboards', { method: 'POST', body: { template: 'lined' } }),
    onSuccess: ({ document }) => {
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      void queryClient.invalidateQueries({ queryKey: ['whiteboards'] })
      navigate(`/whiteboards/${document.id}/edit`)
    },
    onError: (error: Error) => toast.push({ title: 'Could not create whiteboard', description: error.message, tone: 'error' }),
  })

  const createSpreadsheet = useMutation({
    mutationFn: () => api<{ spreadsheet: SpreadsheetDetail }>('/spreadsheets', { method: 'POST', body: {} }),
    onSuccess: ({ spreadsheet }) => {
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      void queryClient.invalidateQueries({ queryKey: ['spreadsheets'] })
      navigate(`/spreadsheets/${spreadsheet.id}/edit`)
    },
    onError: (error: Error) => toast.push({ title: 'Could not create spreadsheet', description: error.message, tone: 'error' }),
  })

  const createNote = useMutation({
    mutationFn: () => api<{ note: NoteDetail }>('/notes', { method: 'POST', body: {} }),
    onSuccess: ({ note }) => {
      void queryClient.invalidateQueries({ queryKey: ['notes'] })
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      navigate(`/notes?open=${note.id}`)
    },
    onError: (error: Error) => toast.push({ title: 'Could not create note', description: error.message, tone: 'error' }),
  })

  if (dashboard.isError) return <ErrorState retry={() => dashboard.refetch()} />

  const recent = dashboard.data ? recentWork(dashboard.data) : []
  const pinned = dashboard.data?.pinnedNotes ?? []

  return (
    <div className="mx-auto max-w-[92rem] p-7 lg:p-10">
      <h1 className="font-display text-4xl font-bold leading-tight lg:text-5xl">Good {greeting()}, {user?.displayName.split(' ')[0]}</h1>
      <p className="mt-2 text-muted">{canCreate(user) ? 'Start something new, or pick up where you left off.' : 'Pick up where you left off.'}</p>

      {canCreate(user) && (
        <div className="mt-8 grid grid-cols-2 gap-4 xl:grid-cols-4">
          <CreateTile tool="documents" icon={FileText} label="New document" hint="Write with your team" pending={createDocument.isPending} onClick={() => createDocument.mutate()} />
          <CreateTile tool="notes" icon={StickyNote} label="New note" hint="Catch a quick thought" pending={createNote.isPending} onClick={() => createNote.mutate()} />
          <CreateTile tool="spreadsheets" icon={Table2} label="New spreadsheet" hint="Budget, plan, and total" pending={createSpreadsheet.isPending} onClick={() => createSpreadsheet.mutate()} />
          <CreateTile tool="whiteboards" icon={PenTool} label="New whiteboard" hint="Sketch it out" pending={createWhiteboard.isPending} onClick={() => createWhiteboard.mutate()} />
        </div>
      )}

      <div className="mt-11 grid gap-x-10 gap-y-11 xl:grid-cols-[minmax(0,1fr)_17rem]">
        <section aria-labelledby="recent-work">
          <h2 id="recent-work" className="font-display text-2xl font-semibold">Recent work</h2>
          {dashboard.isLoading ? (
            <WorkSkeleton />
          ) : recent.length ? (
            <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(14.5rem,1fr))] gap-5">
              {recent.map((item) => (
                <Link key={item.id} to={item.path} className="group rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                  <Card interactive className="h-full">
                    {item.thumb}
                    <div className="flex items-center gap-3 p-4">
                      <ToolIcon tool={item.tool} icon={item.icon} size="sm" />
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate font-semibold">{item.title}</h3>
                        <p className="mt-0.5 text-xs text-muted">{item.when}</p>
                      </div>
                      {item.online > 0 && (
                        <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-1 text-xs font-medium text-emerald-800 dark:text-emerald-300">{item.online} online</span>
                      )}
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          ) : (
            <Card className="mt-4">
              <EmptyState
                icon={Clock3}
                title="No recent work yet"
                description={canCreate(user) ? 'Choose a tool above to create your first file.' : 'Files shared with you will appear here after you open them.'}
              />
            </Card>
          )}
        </section>

        <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-11 max-xl:row-start-1">
        <Today />
        <section aria-labelledby="pinned-notes">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="pinned-notes" className="font-display text-2xl font-semibold">Pinned notes</h2>
            <Link to="/notes" className="rounded text-sm font-medium text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">Open board</Link>
          </div>
          {dashboard.isLoading ? (
            <Skeleton className="mt-4 h-36" />
          ) : pinned.length ? (
            <div className="mt-4 grid grid-cols-2 gap-5 lg:grid-cols-3 xl:grid-cols-1">
              {pinned.map((note, index) => (
                <Link
                  key={note.id}
                  to={`/notes?open=${note.id}`}
                  style={{ background: `var(--note-${note.color}, #ffe680)` }}
                  className={`sticky-note relative flex min-h-36 flex-col justify-between p-5 text-slate-900 transition-transform duration-200 hover:rotate-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${index % 2 ? '-rotate-1' : 'rotate-1'}`}
                >
                  <p className="line-clamp-4 text-[15px] font-medium leading-6">{note.plainText || 'Empty note'}</p>
                  <p className="mt-4 text-xs text-slate-700">{relativeTime(note.updatedAt)}</p>
                </Link>
              ))}
            </div>
          ) : (
            <p className="mt-4 rounded-2xl border border-dashed border-line p-5 text-sm leading-6 text-muted">Pin a note on your board to keep it here.</p>
          )}
        </section>
        </div>
      </div>
    </div>
  )
}

interface WorkItem { id: string; tool: ToolId; icon: LucideIcon; title: string; path: string; when: string; time: number; online: number; thumb: ReactNode }

/** Documents, spreadsheets, and whiteboards in one list, newest first. */
function recentWork(data: DashboardData): WorkItem[] {
  const documents = data.recentDocuments.map((doc): WorkItem => {
    const opened = doc.lastOpenedAt ?? doc.updatedAt
    return { id: doc.id, tool: 'documents', icon: FileText, title: doc.title, path: `/documents/${doc.id}/edit`, when: `Opened ${relativeTime(opened)}`, time: Date.parse(opened), online: doc.activeCollaboratorCount, thumb: <DocumentThumb excerpt={doc.excerpt} /> }
  })
  const sheets = (data.recentSpreadsheets ?? []).map((sheet): WorkItem => (
    { id: sheet.id, tool: 'spreadsheets', icon: Table2, title: sheet.title, path: `/spreadsheets/${sheet.id}/edit`, when: `Updated ${relativeTime(sheet.updatedAt)}`, time: Date.parse(sheet.updatedAt), online: 0, thumb: <SheetThumb rows={sheet.rows} columns={sheet.columns} cellCount={sheet.cellCount} /> }
  ))
  const boards = (data.recentWhiteboards ?? []).map((board): WorkItem => (
    { id: board.id, tool: 'whiteboards', icon: PenTool, title: board.title, path: `/whiteboards/${board.id}/edit`, when: `Updated ${relativeTime(board.updatedAt)}`, time: Date.parse(board.updatedAt), online: board.activeCollaboratorCount, thumb: <BoardThumb excerpt={board.excerpt} /> }
  ))
  return [...documents, ...sheets, ...boards].sort((a, b) => b.time - a.time)
}

function CreateTile({ tool, icon: Icon, label, hint, pending, onClick }: { tool: ToolId; icon: LucideIcon; label: string; hint: string; pending: boolean; onClick: () => void }) {
  return (
    <InteractiveButton
      data-tool={tool}
      disabled={pending}
      hoverY={-3}
      hoverScale={1}
      onClick={onClick}
      aria-label={label}
      className="group relative flex h-36 flex-col justify-end overflow-hidden rounded-3xl bg-[var(--tool)] p-5 text-left text-[var(--tool-on)] focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
    >
      <Icon className="absolute -right-4 -top-4 size-28 rotate-12 opacity-20 transition-transform duration-300 group-hover:rotate-6 group-hover:scale-110" strokeWidth={1.6} aria-hidden="true" />
      <Plus className="absolute left-5 top-5 size-6" strokeWidth={2.5} aria-hidden="true" />
      <span className="font-display text-xl font-bold leading-tight">{label}</span>
      <span className="mt-0.5 text-sm font-medium">{hint}</span>
    </InteractiveButton>
  )
}

function WorkSkeleton() {
  return (
    <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(14.5rem,1fr))] gap-5">
      {[0, 1, 2, 3].map((index) => (
        <Card key={index} className="overflow-hidden"><Skeleton className="h-36 rounded-none" /><Skeleton className="m-4 h-4 w-2/3" /></Card>
      ))}
    </div>
  )
}

function greeting() { const hour = new Date().getHours(); return hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening' }
