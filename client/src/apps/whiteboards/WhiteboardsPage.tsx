import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useInfiniteQuery, useMutation } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { ArchiveRestore, Copy, MoreHorizontal, PenTool, Plus, Search, Star, Trash2 } from 'lucide-react'
import { api } from '../../core/api'
import { useAuth } from '../../core/auth'
import { keys, queryClient } from '../../core/query'
import { canCreate, canOwn, type DocumentDetail, type DocumentSummary, type Page } from '../../core/types'
import { useToast } from '../../core/toast'
import {
  Button, Card, EmptyState, ErrorState, IconButton, Input, InteractiveButton, MenuItemButton, MenuPopover, Modal, Segmented, Select, Skeleton,
} from '../../components/ui'
import { useDismissibleLayer } from '../../hooks/useDismissibleLayer'
import { cn, relativeTime } from '../../lib/utils'
import type { PaperTemplate } from './ink-types'

export default function WhiteboardsPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [params, setParams] = useSearchParams()

  const view = params.get('view') === 'trash' ? 'trash' : 'active'
  const starred = params.get('starred') === 'true'
  const [search, setSearch] = useState(params.get('search') ?? '')
  const [debounced, setDebounced] = useState(search)
  const [sort, setSort] = useState<'updatedAt' | 'createdAt' | 'title'>('updatedAt')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [createOpen, setCreateOpen] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [template, setTemplate] = useState<PaperTemplate>('lined')
  const [menuId, setMenuId] = useState<string | null>(null)
  const filters = useMemo(
    () => ({ view, starred: starred && view === 'active' ? 'true' : '', search: debounced, sort, order }),
    [view, starred, debounced, sort, order],
  )

  useEffect(() => {
    document.title = `${view === 'trash' ? 'Trash' : 'Whiteboards'} · Northstar Workspace`
  }, [view])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search.trim()), 250)
    return () => clearTimeout(timer)
  }, [search])

  const list = useInfiniteQuery({
    queryKey: keys.whiteboards(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const qs = new URLSearchParams({ view: filters.view, limit: '24', sort: filters.sort, order: filters.order })
      if (filters.starred) qs.set('starred', 'true')
      if (filters.search) qs.set('search', filters.search)
      if (pageParam) qs.set('cursor', pageParam)
      return api<Page<DocumentSummary>>(`/whiteboards?${qs}`)
    },
    getNextPageParam: (lastPage) => lastPage.pageInfo.nextCursor ?? undefined,
  })

  const items = useMemo(() => list.data?.pages.flatMap((page) => page.items) ?? [], [list.data])

  const create = useMutation({
    mutationFn: () =>
      api<{ document: DocumentDetail }>('/whiteboards', {
        method: 'POST',
        body: { ...(newTitle.trim() ? { title: newTitle.trim() } : {}), template },
      }),
    onSuccess: ({ document }) => {
      setCreateOpen(false)
      setNewTitle('')
      void queryClient.invalidateQueries({ queryKey: ['whiteboards'] })
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      navigate(`/whiteboards/${document.id}/edit`)
    },
    onError: (error: Error) => toast.push({ title: 'Could not create whiteboard', description: error.message, tone: 'error' }),
  })

  const act = useMutation({
    mutationFn: async ({ type, board }: { type: 'star' | 'duplicate' | 'trash' | 'restore'; board: DocumentSummary }) => {
      if (type === 'star') return api(`/whiteboards/${board.id}/star`, { method: 'POST', body: { starred: !board.isStarred } })
      if (type === 'duplicate') return api<{ document: DocumentDetail }>(`/whiteboards/${board.id}/duplicate`, { method: 'POST', body: {} })
      if (type === 'trash') return api(`/whiteboards/${board.id}`, { method: 'DELETE' })
      return api(`/whiteboards/${board.id}/restore`, { method: 'POST', body: {} })
    },
    onSuccess: (_, { type, board }) => {
      setMenuId(null)
      void queryClient.invalidateQueries({ queryKey: ['whiteboards'] })
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      const titles: Record<string, string> = {
        star: board.isStarred ? 'Removed from starred' : 'Whiteboard starred',
        duplicate: 'Whiteboard duplicated',
        trash: 'Moved to trash',
        restore: 'Whiteboard restored',
      }
      toast.push({ title: titles[type] ?? 'Updated' })
    },
    onError: (error: Error) => toast.push({ title: 'Action failed', description: error.message, tone: 'error' }),
  })

  if (list.isError) return <ErrorState retry={() => list.refetch()} />

  return (
    <div className="mx-auto max-w-[96rem] p-7 lg:p-10">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{view === 'trash' ? 'Whiteboard Trash' : 'Whiteboards'}</h1>
          <p className="mt-2 text-sm text-muted">
            {view === 'trash' ? 'Restore deleted notebooks back to your library.' : 'Multi-page digital ink notebooks & collaborative tablet canvases.'}
          </p>
        </div>
        {canCreate(user) && view === 'active' && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" />
            New whiteboard
          </Button>
        )}
      </header>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Segmented
          label="Whiteboard filter"
          value={view === 'trash' ? 'trash' : starred ? 'starred' : 'all'}
          onChange={(nextView) => {
            setParams((current) => {
              const next = new URLSearchParams(current)
              if (nextView === 'trash') { next.set('view', 'trash'); next.delete('starred') }
              else if (nextView === 'starred') { next.delete('view'); next.set('starred', 'true') }
              else { next.delete('view'); next.delete('starred') }
              return next
            })
          }}
          options={[
            { value: 'all', label: 'All whiteboards' },
            { value: 'starred', label: 'Starred' },
            { value: 'trash', label: 'Trash' },
          ]}
        />
        <div className="relative min-w-56 flex-1">
          <Search className="absolute left-3 top-3 size-4 text-muted" />
          <Input className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search whiteboards" aria-label="Search whiteboards" />
        </div>
        <Select
          aria-label="Sort whiteboards"
          value={`${sort}:${order}`}
          onChange={(e) => {
            const [nextSort, nextOrder] = e.target.value.split(':') as ['updatedAt' | 'createdAt' | 'title', 'asc' | 'desc']
            setSort(nextSort)
            setOrder(nextOrder)
          }}
          className="w-44"
        >
          <option value="updatedAt:desc">Recently updated</option>
          <option value="createdAt:desc">Newest first</option>
          <option value="title:asc">Title A–Z</option>
        </Select>
      </div>

      {list.isLoading ? (
        <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="p-4"><Skeleton className="size-10" /><Skeleton className="mt-6 h-4 w-2/3" /><Skeleton className="mt-3 h-3 w-1/2" /></Card>
          ))}
        </div>
      ) : items.length ? (
        <>
          <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map((board, index) => (
              <motion.div
                key={board.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, delay: Math.min(index * 0.03, 0.2) }}
              >
                <Card interactive className="group relative flex h-full flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <span className="grid size-10 place-items-center rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-300">
                      <PenTool className="size-5" />
                    </span>
                    <div className="flex items-center gap-1">
                      {board.isStarred && <Star className="size-4 fill-amber-400 text-amber-400" aria-label="Starred" />}
                      <BoardMenu
                        board={board}
                        view={view}
                        open={menuId === board.id}
                        canCreateItem={canCreate(user)}
                        onToggle={() => setMenuId(menuId === board.id ? null : board.id)}
                        onClose={() => setMenuId(null)}
                        onAction={(type) => act.mutate({ type, board })}
                      />
                    </div>
                  </div>
                  <Link to={`/whiteboards/${board.id}/edit`} className="mt-5 flex-1">
                    <h2 className="truncate text-base font-semibold group-hover:text-brand">{board.title}</h2>
                    <p className="mt-1 line-clamp-2 text-xs text-muted">{board.excerpt || 'Open canvas to ink, write notes, and add pages.'}</p>
                  </Link>
                  <div className="mt-5 flex items-center justify-between text-xs text-muted">
                    <span>{relativeTime(board.updatedAt)} · {board.owner?.displayName ?? 'Owner'}</span>
                    {board.activeCollaboratorCount > 0 && <span className="text-emerald-600 dark:text-emerald-300">{board.activeCollaboratorCount} online</span>}
                  </div>
                </Card>
              </motion.div>
            ))}
          </div>
          {list.hasNextPage && (
            <div className="mt-8 text-center">
              <Button variant="secondary" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                {list.isFetchingNextPage ? 'Loading…' : 'Load more whiteboards'}
              </Button>
            </div>
          )}
        </>
      ) : (
        <Card className="mt-7">
          <EmptyState
            icon={PenTool}
            title={view === 'trash' ? 'Trash is empty' : starred ? 'No starred whiteboards' : 'No whiteboards yet'}
            description={view === 'trash' ? 'Deleted whiteboards stay here until you restore them.' : 'Start a tablet-ready ink notebook with pages and real-time collaboration.'}
            action={view === 'active' && !starred && canCreate(user) && (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="size-4" />
                Create whiteboard
              </Button>
            )}
          />
        </Card>
      )}

      <Modal
        open={createOpen}
        onClose={() => { setCreateOpen(false); setNewTitle('') }}
        title="New whiteboard"
        description="Choose a paper template for your multi-page ink notebook."
      >
        <form onSubmit={(e) => { e.preventDefault(); create.mutate() }}>
          <label htmlFor="wb-title-input" className="mb-2 block text-sm font-medium">Title</label>
          <Input id="wb-title-input" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Untitled whiteboard" maxLength={150} />
          <p className="mb-2 mt-4 text-sm font-medium">Starter paper template</p>
          <div className="grid grid-cols-2 gap-2.5">
            {([
              { id: 'lined', label: 'Ruled lines', hint: 'Nebo notebook writing' },
              { id: 'grid', label: 'Square grid', hint: 'Diagrams & wireframes' },
              { id: 'dotted', label: 'Dot grid', hint: 'Bullet sketching' },
              { id: 'blank', label: 'Blank canvas', hint: 'Freehand whiteboard' },
            ] as const).map((item) => (
              <InteractiveButton
                key={item.id}
                onClick={() => setTemplate(item.id)}
                className={cn(
                  'rounded-xl border p-3 text-left transition-colors',
                  template === item.id ? 'border-brand bg-brand-soft ring-1 ring-brand' : 'border-line hover:bg-canvas',
                )}
              >
                <span className="block text-sm font-semibold">{item.label}</span>
                <span className="text-xs text-muted">{item.hint}</span>
              </InteractiveButton>
            ))}
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => { setCreateOpen(false); setNewTitle('') }}>Cancel</Button>
            <Button type="submit" loading={create.isPending}>Create whiteboard</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

function BoardMenu({
  board,
  view,
  open,
  canCreateItem,
  onToggle,
  onClose,
  onAction,
}: {
  board: DocumentSummary
  view: 'active' | 'trash'
  open: boolean
  canCreateItem: boolean
  onToggle: () => void
  onClose: () => void
  onAction: (type: 'star' | 'duplicate' | 'trash' | 'restore') => void
}) {
  const ref = useDismissibleLayer(open, onClose)
  return (
    <div ref={ref} className="relative">
      <IconButton label={`Actions for ${board.title}`} size="icon-sm" aria-expanded={open} aria-haspopup="menu" onClick={onToggle}>
        <MoreHorizontal className="size-4" />
      </IconButton>
      {open && (
        <MenuPopover label={`Actions for ${board.title}`} className="absolute right-0 top-9 z-30 w-44">
          {view === 'active' ? (
            <>
              <MenuItemButton icon={Star} onClick={() => onAction('star')}>{board.isStarred ? 'Unstar' : 'Star'}</MenuItemButton>
              {canCreateItem && <MenuItemButton icon={Copy} onClick={() => onAction('duplicate')}>Duplicate</MenuItemButton>}
              {canOwn(board.effectivePermission) && <MenuItemButton icon={Trash2} danger onClick={() => onAction('trash')}>Move to trash</MenuItemButton>}
            </>
          ) : (
            canOwn(board.effectivePermission) && <MenuItemButton icon={ArchiveRestore} onClick={() => onAction('restore')}>Restore</MenuItemButton>
          )}
        </MenuPopover>
      )}
    </div>
  )
}
