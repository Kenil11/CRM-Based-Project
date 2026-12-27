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
import { BoardThumb, Button, Card, EmptyState, ErrorState, IconButton, Input, InteractiveButton, MenuItemButton, MenuPopover, Modal, PageHeader, Segmented, Select, Skeleton } from '../../components/ui'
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
      <PageHeader
        tool="whiteboards"
        icon={PenTool}
        title={view === 'trash' ? 'Whiteboard Trash' : 'Whiteboards'}
        description={view === 'trash' ? 'Restore deleted notebooks back to your library.' : 'Multi-page digital ink notebooks & collaborative tablet canvases.'}
        actions={canCreate(user) && view === 'active' && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" />
            New whiteboard
          </Button>
        )}
      />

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
        <div className="mt-7 grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="p-4"><Skeleton className="size-10" /><Skeleton className="mt-6 h-4 w-2/3" /><Skeleton className="mt-3 h-3 w-1/2" /></Card>
          ))}
        </div>
      ) : items.length ? (
        <>
          <div className="mt-7 grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-5">
            {items.map((board, index) => (
              <motion.div
                key={board.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, delay: Math.min(index * 0.03, 0.2) }}
              >
                <Card interactive className="group relative h-full">
                  <Link to={`/whiteboards/${board.id}/edit`} className="block h-full rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                    <BoardThumb excerpt={board.excerpt} />
                    <div className="p-4 pr-12">
                      <h2 className="truncate font-semibold">{board.title}</h2>
                      <p className="mt-1 truncate text-xs text-muted">{board.owner?.displayName ?? 'Owner'}, {relativeTime(board.updatedAt)}</p>
                      {board.activeCollaboratorCount > 0 && <p className="mt-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">{board.activeCollaboratorCount} online</p>}
                    </div>
                  </Link>
                  {board.isStarred && <Star className="pointer-events-none absolute right-4 top-4 size-4 fill-amber-400 text-amber-500" aria-label="Starred" />}
                  <div className="absolute right-3 top-[9.9rem]">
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
