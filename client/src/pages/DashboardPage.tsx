import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { FilePlus2, FileText, PenTool, Plus, Sparkles, StickyNote, Table2 } from 'lucide-react'
import { motion } from 'framer-motion'
import { api } from '../core/api'
import { useAuth } from '../core/auth'
import { keys, queryClient } from '../core/query'
import { useToast } from '../core/toast'
import type { DocumentDetail, DocumentSummary, NoteDetail, NoteSummary, SpreadsheetDetail, SpreadsheetSummary } from '../core/types'
import { canCreate } from '../core/types'
import { Button, Card, EmptyState, ErrorState, Skeleton } from '../components/ui'
import { relativeTime } from '../lib/utils'

export default function DashboardPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()

  useEffect(() => { document.title = 'Home · Northstar Workspace' }, [])

  const dashboard = useQuery({
    queryKey: keys.dashboard,
    queryFn: () => api<{ recentDocuments: DocumentSummary[]; pinnedNotes: NoteSummary[]; recentSpreadsheets?: SpreadsheetSummary[]; recentWhiteboards?: DocumentSummary[]; permissions: { canCreate: boolean } }>('/dashboard'),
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

  return (
    <div className="mx-auto max-w-[92rem] p-7 lg:p-10">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="flex items-center gap-2 text-sm font-semibold text-brand"><Sparkles className="size-4" />Your workspace</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Good {greeting()}, {user?.displayName.split(' ')[0]}</h1>
          <p className="mt-2 text-sm text-muted">Pick up where you left off or start something new.</p>
        </div>
        {canCreate(user) && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => createNote.mutate()} disabled={createNote.isPending}>
              <StickyNote className="size-4" />
              New note
            </Button>
            <Button variant="secondary" onClick={() => createSpreadsheet.mutate()} disabled={createSpreadsheet.isPending}>
              <Table2 className="size-4" />
              New spreadsheet
            </Button>
            <Button variant="secondary" onClick={() => createWhiteboard.mutate()} disabled={createWhiteboard.isPending}>
              <PenTool className="size-4" />
              New whiteboard
            </Button>
            <Button onClick={() => createDocument.mutate()} disabled={createDocument.isPending}>
              <FilePlus2 className="size-4" />
              New document
            </Button>
          </div>
        )}
      </header>
      <section className="mt-10">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Recent documents</h2>
            <p className="text-sm text-muted">Your latest work, in one place.</p>
          </div>
          <Link to="/documents" className="text-sm font-medium text-brand hover:underline">View all</Link>
        </div>
        {dashboard.isLoading ? (
          <GridSkeleton />
        ) : dashboard.data?.recentDocuments.length ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {dashboard.data.recentDocuments.map((doc, index) => (
              <motion.div
                key={doc.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: Math.min(index * 0.035, 0.2) }}
              >
                <Link to={`/documents/${doc.id}/edit`}>
                  <Card interactive className="group h-full p-4">
                    <div className="mb-8 flex items-start justify-between">
                      <span className="grid size-10 place-items-center rounded-xl bg-blue-500/10 text-blue-600"><FileText className="size-5" /></span>
                      {doc.activeCollaboratorCount > 0 && (
                        <span className="rounded-full bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                          {doc.activeCollaboratorCount} online
                        </span>
                      )}
                    </div>
                    <h3 className="truncate font-semibold group-hover:text-brand">{doc.title}</h3>
                    <p className="mt-1 line-clamp-2 min-h-10 text-sm text-muted">{doc.excerpt || 'A new document ready for your ideas.'}</p>
                    <p className="mt-4 text-xs text-muted">Opened {relativeTime(doc.lastOpenedAt ?? doc.updatedAt)}</p>
                  </Card>
                </Link>
              </motion.div>
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState
              icon={FileText}
              title="Nothing opened yet"
              description={canCreate(user) ? 'Create a document to begin writing with your team.' : 'Shared documents will appear here after you open them.'}
              action={canCreate(user) && <Button onClick={() => createDocument.mutate()}><Plus className="size-4" />Create document</Button>}
            />
          </Card>
        )}
      </section>
      <section className="mt-10">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Pinned notes</h2>
            <p className="text-sm text-muted">Small things worth keeping in view.</p>
          </div>
          <Link to="/notes" className="text-sm font-medium text-brand hover:underline">Open board</Link>
        </div>
        {dashboard.isLoading ? (
          <GridSkeleton count={3} />
        ) : dashboard.data?.pinnedNotes.length ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {dashboard.data.pinnedNotes.map((note, index) => (
              <motion.div
                key={note.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: Math.min(index * 0.035, 0.2) }}
              >
                <Link to={`/notes?open=${note.id}`}>
                  <Card className="min-h-36 border-0 p-5 shadow-sm transition-transform hover:-translate-y-0.5" style={{ background: `var(--note-${note.color}, #fff6b9)` }}>
                    <StickyNote className="size-4 text-slate-600" />
                    <p className="mt-4 line-clamp-3 text-sm leading-6 text-slate-900">{note.plainText || 'Empty note'}</p>
                    <p className="mt-3 text-xs text-slate-600">{relativeTime(note.updatedAt)}</p>
                  </Card>
                </Link>
              </motion.div>
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState icon={StickyNote} title="Nothing pinned yet" description="Pin your most useful notes and they’ll stay close at hand." />
          </Card>
        )}
      </section>
      <section className="mt-10">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Recent spreadsheets</h2>
            <p className="text-sm text-muted">Budgets, models, and live formula tables.</p>
          </div>
          <Link to="/spreadsheets" className="text-sm font-medium text-brand hover:underline">View all</Link>
        </div>
        {dashboard.isLoading ? (
          <GridSkeleton count={2} />
        ) : dashboard.data?.recentSpreadsheets?.length ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {dashboard.data.recentSpreadsheets.map((sheet, index) => (
              <motion.div
                key={sheet.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: Math.min(index * 0.035, 0.2) }}
              >
                <Link to={`/spreadsheets/${sheet.id}/edit`}>
                  <Card interactive className="group h-full p-4">
                    <span className="mb-6 grid size-10 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-300">
                      <Table2 className="size-5" />
                    </span>
                    <h3 className="truncate font-semibold group-hover:text-brand">{sheet.title}</h3>
                    <p className="mt-1 text-sm text-muted">{sheet.rows} × {sheet.columns} · {sheet.cellCount} populated</p>
                    <p className="mt-4 text-xs text-muted">Updated {relativeTime(sheet.updatedAt)}</p>
                  </Card>
                </Link>
              </motion.div>
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState
              icon={Table2}
              title="No spreadsheets yet"
              description={canCreate(user) ? 'Create a spreadsheet to organize data with formulas.' : 'Shared spreadsheets will appear here.'}
              action={canCreate(user) && <Button onClick={() => createSpreadsheet.mutate()}><Plus className="size-4" />Create spreadsheet</Button>}
            />
          </Card>
        )}
      </section>
      <section className="mt-10">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Recent whiteboards</h2>
            <p className="text-sm text-muted">Multi-page ink notebooks and live team sketches.</p>
          </div>
          <Link to="/whiteboards" className="text-sm font-medium text-brand hover:underline">View all</Link>
        </div>
        {dashboard.isLoading ? (
          <GridSkeleton count={2} />
        ) : dashboard.data?.recentWhiteboards?.length ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {dashboard.data.recentWhiteboards.map((board, index) => (
              <motion.div
                key={board.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: Math.min(index * 0.035, 0.2) }}
              >
                <Link to={`/whiteboards/${board.id}/edit`}>
                  <Card interactive className="group h-full p-4">
                    <span className="mb-6 grid size-10 place-items-center rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-300">
                      <PenTool className="size-5" />
                    </span>
                    <h3 className="truncate font-semibold group-hover:text-brand">{board.title}</h3>
                    <p className="mt-1 line-clamp-2 min-h-10 text-sm text-muted">{board.excerpt || 'Open to sketch, ink notes, and add pages.'}</p>
                    <p className="mt-4 text-xs text-muted">Updated {relativeTime(board.updatedAt)}</p>
                  </Card>
                </Link>
              </motion.div>
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState
              icon={PenTool}
              title="Start an ink notebook"
              description={canCreate(user) ? 'Create a multi-page whiteboard with stylus inking.' : 'Shared whiteboards will appear here.'}
              action={canCreate(user) && <Button onClick={() => createWhiteboard.mutate()}><Plus className="size-4" />Create whiteboard</Button>}
            />
          </Card>
        )}
      </section>
    </div>
  )
}

function GridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <Card className="p-4" key={i}><Skeleton className="size-10" /><Skeleton className="mt-8 h-4 w-2/3" /><Skeleton className="mt-3 h-3 w-full" /></Card>
      ))}
    </div>
  )
}
function greeting() { const hour = new Date().getHours(); return hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening' }
