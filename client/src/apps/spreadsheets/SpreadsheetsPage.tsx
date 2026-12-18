import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useInfiniteQuery, useMutation } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { Copy, MoreHorizontal, Plus, Search, Star, Table2, Trash2, RotateCcw } from 'lucide-react'
import { api } from '../../core/api'
import { useAuth } from '../../core/auth'
import { keys, queryClient } from '../../core/query'
import { canCreate, canOwn, type Page, type SpreadsheetDetail, type SpreadsheetSummary } from '../../core/types'
import { useToast } from '../../core/toast'
import { Badge, Button, Card, EmptyState, ErrorState, IconButton, Input, MenuItemButton, MenuPopover, Modal, Segmented, Select, Skeleton } from '../../components/ui'
import { useDismissibleLayer } from '../../hooks/useDismissibleLayer'
import { cn, relativeTime } from '../../lib/utils'

export default function SpreadsheetsPage() {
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
  const [menuId, setMenuId] = useState<string | null>(null)
  const filters = useMemo(
    () => ({ view, starred: starred && view === 'active' ? 'true' : '', search: debounced, sort, order }),
    [view, starred, debounced, sort, order],
  )

  useEffect(() => {
    document.title = `${view === 'trash' ? 'Trash' : 'Spreadsheets'} · Northstar Workspace`
  }, [view])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search.trim()), 250)
    return () => clearTimeout(timer)
  }, [search])

  const list = useInfiniteQuery({
    queryKey: keys.spreadsheets(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const qs = new URLSearchParams({ view: filters.view, limit: '24', sort: filters.sort, order: filters.order })
      if (filters.starred) qs.set('starred', 'true')
      if (filters.search) qs.set('search', filters.search)
      if (pageParam) qs.set('cursor', pageParam)
      return api<Page<SpreadsheetSummary>>(`/spreadsheets?${qs}`)
    },
    getNextPageParam: (lastPage) => lastPage.pageInfo.nextCursor ?? undefined,
  })

  const items = useMemo(
    () => list.data?.pages.flatMap((page) => page.items) ?? [],
    [list.data],
  )

  const create = useMutation({
    mutationFn: () =>
      api<{ spreadsheet: SpreadsheetDetail }>('/spreadsheets', {
        method: 'POST',
        body: { ...(newTitle.trim() ? { title: newTitle.trim() } : {}) },
      }),
    onSuccess: ({ spreadsheet }) => {
      setCreateOpen(false)
      setNewTitle('')
      void queryClient.invalidateQueries({ queryKey: ['spreadsheets'] })
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      navigate(`/spreadsheets/${spreadsheet.id}/edit`)
    },
    onError: (error: Error) => toast.push({ title: 'Could not create spreadsheet', description: error.message, tone: 'error' }),
  })

  const duplicate = useMutation({
    mutationFn: (id: string) => api<{ spreadsheet: SpreadsheetDetail }>(`/spreadsheets/${id}/duplicate`, { method: 'POST', body: {} }),
    onSuccess: ({ spreadsheet }) => {
      setMenuId(null)
      void queryClient.invalidateQueries({ queryKey: ['spreadsheets'] })
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      toast.push({ title: 'Spreadsheet duplicated' })
      navigate(`/spreadsheets/${spreadsheet.id}/edit`)
    },
    onError: (error: Error) => toast.push({ title: 'Could not duplicate', description: error.message, tone: 'error' }),
  })

  const star = useMutation({
    mutationFn: ({ id, next }: { id: string; next: boolean }) =>
      api(`/spreadsheets/${id}/star`, { method: next ? 'POST' : 'DELETE', ...(next ? { body: {} } : {}) }),
    onSuccess: () => {
      setMenuId(null)
      void queryClient.invalidateQueries({ queryKey: ['spreadsheets'] })
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
    },
    onError: (error: Error) => toast.push({ title: 'Could not update star', description: error.message, tone: 'error' }),
  })

  const trash = useMutation({
    mutationFn: (id: string) => api(`/spreadsheets/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setMenuId(null)
      void queryClient.invalidateQueries({ queryKey: ['spreadsheets'] })
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      toast.push({ title: 'Spreadsheet moved to trash' })
    },
    onError: (error: Error) => toast.push({ title: 'Could not delete', description: error.message, tone: 'error' }),
  })

  const restore = useMutation({
    mutationFn: (id: string) => api(`/spreadsheets/${id}/restore`, { method: 'POST', body: {} }),
    onSuccess: () => {
      setMenuId(null)
      void queryClient.invalidateQueries({ queryKey: ['spreadsheets'] })
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      toast.push({ title: 'Spreadsheet restored' })
    },
    onError: (error: Error) => toast.push({ title: 'Could not restore', description: error.message, tone: 'error' }),
  })

  if (list.isError) return <ErrorState retry={() => list.refetch()} />

  return (
    <div className="mx-auto max-w-[96rem] p-7 lg:p-10">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{view === 'trash' ? 'Spreadsheet Trash' : 'Spreadsheets'}</h1>
          <p className="mt-2 text-sm text-muted">
            {view === 'trash' ? 'Restore deleted workbooks back to your library.' : 'Track numbers, budgets, and live formula tables with your team.'}
          </p>
        </div>
        {canCreate(user) && view === 'active' && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" />
            New spreadsheet
          </Button>
        )}
      </header>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Segmented
          label="Spreadsheet filter"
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
            { value: 'all', label: 'All spreadsheets' },
            { value: 'starred', label: 'Starred' },
            { value: 'trash', label: 'Trash' },
          ]}
        />
        <div className="relative min-w-56 flex-1">
          <Search className="absolute left-3 top-3 size-4 text-muted" />
          <Input className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search spreadsheets" aria-label="Search spreadsheets" />
        </div>
        <Select
          aria-label="Sort spreadsheets"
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
          {Array.from({ length: 4 }).map((_, index) => (
            <Card key={index} className="p-4"><Skeleton className="size-10" /><Skeleton className="mt-6 h-4 w-2/3" /><Skeleton className="mt-3 h-3 w-1/2" /></Card>
          ))}
        </div>
      ) : items.length ? (
        <>
          <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map((sheet, index) => (
              <motion.div
                key={sheet.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, delay: Math.min(index * 0.03, 0.2) }}
              >
                <Card interactive className="group relative flex h-full flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <span className="grid size-10 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-300">
                      <Table2 className="size-5" />
                    </span>
                    <div className="flex items-center gap-1">
                      {sheet.isStarred && <Star className="size-4 fill-amber-400 text-amber-400" aria-label="Starred" />}
                      <SheetActionMenu
                        sheet={sheet}
                        view={view}
                        open={menuId === sheet.id}
                        canCreateItem={canCreate(user)}
                        onToggle={() => setMenuId(menuId === sheet.id ? null : sheet.id)}
                        onClose={() => setMenuId(null)}
                        onDuplicate={() => duplicate.mutate(sheet.id)}
                        onToggleStar={() => star.mutate({ id: sheet.id, next: !sheet.isStarred })}
                        onTrash={() => trash.mutate(sheet.id)}
                        onRestore={() => restore.mutate(sheet.id)}
                      />
                    </div>
                  </div>
                  <Link to={`/spreadsheets/${sheet.id}/edit`} className="mt-5 flex-1">
                    <h2 className="truncate text-base font-semibold group-hover:text-brand">{sheet.title}</h2>
                    <p className="mt-1 text-xs text-muted">
                      {sheet.rows} rows × {sheet.columns} cols · {sheet.cellCount} populated cell{sheet.cellCount === 1 ? '' : 's'}
                    </p>
                  </Link>
                  <div className="mt-5 flex items-center justify-between text-xs text-muted">
                    <span>{relativeTime(sheet.updatedAt)} · {sheet.owner?.displayName ?? 'Owner'}</span>
                    <Badge tone="neutral">{sheet.effectivePermission}</Badge>
                  </div>
                </Card>
              </motion.div>
            ))}
          </div>
          {list.hasNextPage && (
            <div className="mt-8 text-center">
              <Button variant="secondary" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                {list.isFetchingNextPage ? 'Loading…' : 'Load more spreadsheets'}
              </Button>
            </div>
          )}
        </>
      ) : (
        <Card className="mt-7">
          <EmptyState
            icon={Table2}
            title={view === 'trash' ? 'Trash is empty' : starred ? 'No starred spreadsheets' : 'No spreadsheets yet'}
            description={view === 'trash' ? 'Deleted spreadsheets stay here until you restore them.' : 'Create your first sheet to work with structured cells and formulas.'}
            action={view === 'active' && !starred && canCreate(user) && (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="size-4" />
                Create spreadsheet
              </Button>
            )}
          />
        </Card>
      )}

      <Modal
        open={createOpen}
        onClose={() => { setCreateOpen(false); setNewTitle('') }}
        title="New spreadsheet"
        description="Start a grid workspace with live formula support."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            create.mutate()
          }}
        >
          <label htmlFor="sheet-title-input" className="mb-2 block text-sm font-medium">Title</label>
          <Input
            id="sheet-title-input"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Untitled spreadsheet"
            maxLength={150}
          />
          <div className="mt-6 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => { setCreateOpen(false); setNewTitle('') }}>Cancel</Button>
            <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'Create spreadsheet'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

function SheetActionMenu({
  sheet,
  view,
  open,
  canCreateItem,
  onToggle,
  onClose,
  onDuplicate,
  onToggleStar,
  onTrash,
  onRestore,
}: {
  sheet: SpreadsheetSummary
  view: 'active' | 'trash'
  open: boolean
  canCreateItem: boolean
  onToggle: () => void
  onClose: () => void
  onDuplicate: () => void
  onToggleStar: () => void
  onTrash: () => void
  onRestore: () => void
}) {
  const ref = useDismissibleLayer(open, onClose)

  return (
    <div ref={ref} className="relative">
      <IconButton
        label={`Actions for ${sheet.title}`}
        size="icon-sm"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={onToggle}
      >
        <MoreHorizontal className="size-4" />
      </IconButton>
      {open && (
        <MenuPopover label="Spreadsheet actions" className="absolute right-0 top-9 z-30 w-44">
          {view === 'active' ? (
            <>
              <MenuItemButton icon={Star} onClick={onToggleStar}>
                {sheet.isStarred ? 'Unstar' : 'Star'}
              </MenuItemButton>
              {canCreateItem && (
                <MenuItemButton icon={Copy} onClick={onDuplicate}>
                  Duplicate
                </MenuItemButton>
              )}
              {canOwn(sheet.effectivePermission) && (
                <MenuItemButton icon={Trash2} danger onClick={onTrash}>
                  Move to trash
                </MenuItemButton>
              )}
            </>
          ) : (
            canOwn(sheet.effectivePermission) && (
              <MenuItemButton icon={RotateCcw} onClick={onRestore}>
                Restore
              </MenuItemButton>
            )
          )}
        </MenuPopover>
      )}
    </div>
  )
}
