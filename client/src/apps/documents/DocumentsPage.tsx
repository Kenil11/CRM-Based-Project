import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useInfiniteQuery, useMutation } from '@tanstack/react-query'
import { ArchiveRestore, ArrowDownAZ, Copy, FilePlus2, FileText, Grid2X2, List, MoreHorizontal, Plus, Search, Star, Trash2 } from 'lucide-react'
import { motion } from 'framer-motion'
import { api } from '../../core/api'
import { useAuth } from '../../core/auth'
import { keys, queryClient } from '../../core/query'
import { canCreate, canOwn, type DocumentDetail, type DocumentSummary, type Page } from '../../core/types'
import { useToast } from '../../core/toast'
import { Button, Card, EmptyState, ErrorState, IconButton, Input, InteractiveButton, MenuItemButton, MenuPopover, Modal, Segmented, Select, Skeleton } from '../../components/ui'
import { useDismissibleLayer } from '../../hooks/useDismissibleLayer'
import { cn, relativeTime } from '../../lib/utils'

type View = 'grid' | 'list'
type Filters = {
  search: string
  view: 'active' | 'trash'
  starred: boolean
  sort: 'updatedAt' | 'createdAt' | 'title' | 'lastOpenedAt'
  order: 'asc' | 'desc'
}

export default function DocumentsPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState(params.get('search') ?? '')
  const [debounced, setDebounced] = useState(search)
  const [display, setDisplay] = useState<View>(() => (localStorage.getItem(`northstar-document-view-${user?.id}`) as View | null) ?? 'grid')
  const [create, setCreate] = useState(false)
  const [rename, setRename] = useState<DocumentSummary | null>(null)
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)

  const filters: Filters = useMemo(() => ({
    search: debounced,
    view: params.get('view') === 'trash' ? 'trash' : 'active',
    starred: params.get('starred') === 'true',
    sort: (params.get('sort') as Filters['sort']) ?? 'updatedAt',
    order: params.get('order') === 'asc' ? 'asc' : 'desc',
  }), [debounced, params])

  useEffect(() => {
    document.title = `${filters.view === 'trash' ? 'Trash' : 'Documents'} · Northstar Workspace`
  }, [filters.view])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search.trim()), 300)
    return () => clearTimeout(timer)
  }, [search])

  const documents = useInfiniteQuery({
    queryKey: keys.documents(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const qs = new URLSearchParams({
        view: filters.view,
        sort: filters.sort,
        order: filters.order,
        limit: '25',
      })
      if (filters.search) qs.set('search', filters.search)
      if (filters.starred) qs.set('starred', 'true')
      if (pageParam) qs.set('cursor', pageParam)
      return api<Page<DocumentSummary>>(`/documents?${qs}`)
    },
    getNextPageParam: (lastPage) => lastPage.pageInfo.nextCursor ?? undefined,
  })

  const items = useMemo(
    () => documents.data?.pages.flatMap((page) => page.items) ?? [],
    [documents.data],
  )

  const invalidate = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['documents'] }),
    queryClient.invalidateQueries({ queryKey: keys.dashboard }),
  ])

  const createDoc = useMutation({
    mutationFn: (body: { title?: string; pageSize: 'a4' | 'letter' }) => api<{ document: DocumentDetail }>('/documents', { method: 'POST', body }),
    onSuccess: ({ document }) => {
      void invalidate()
      setCreate(false)
      toast.push({ title: 'Document created' })
      navigate(`/documents/${document.id}/edit`)
    },
    onError: (error: Error) => toast.push({ title: 'Could not create document', description: error.message, tone: 'error' }),
  })

  const mutateDoc = useMutation({
    mutationFn: async ({ type, doc, title }: { type: 'star' | 'duplicate' | 'trash' | 'restore' | 'rename'; doc: DocumentSummary; title?: string }) => {
      if (type === 'star') return api(`/documents/${doc.id}/star`, { method: 'POST', body: { starred: !doc.isStarred } })
      if (type === 'duplicate') return api(`/documents/${doc.id}/duplicate`, { method: 'POST', body: {} })
      if (type === 'trash') return api(`/documents/${doc.id}`, { method: 'DELETE' })
      if (type === 'restore') return api(`/documents/${doc.id}/restore`, { method: 'POST', body: {} })
      return api(`/documents/${doc.id}`, { method: 'PATCH', body: { title } })
    },
    onSuccess: (_, variables) => {
      void invalidate()
      setRename(null)
      setOpenMenuId(null)
      const labels: Record<string, string> = {
        trash: 'Moved to trash',
        restore: 'Document restored',
        duplicate: 'Copy created',
        star: variables.doc.isStarred ? 'Removed from starred' : 'Document starred',
        rename: 'Document renamed',
      }
      toast.push({ title: labels[variables.type] ?? 'Document updated' })
    },
    onError: (error: Error) => toast.push({ title: 'Could not update document', description: error.message, tone: 'error' }),
  })

  function setFilter(key: string, value: string | null) {
    setParams((current) => {
      const next = new URLSearchParams(current)
      if (value) next.set(key, value)
      else next.delete(key)
      return next
    })
  }

  function handleAction(doc: DocumentSummary, type: 'star' | 'duplicate' | 'trash' | 'restore' | 'rename') {
    setOpenMenuId(null)
    if (type === 'rename') setRename(doc)
    else mutateDoc.mutate({ type, doc })
  }

  if (documents.isError) return <ErrorState retry={() => documents.refetch()} />

  return (
    <div className="mx-auto max-w-[96rem] p-7 lg:p-10">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{filters.view === 'trash' ? 'Trash' : 'Documents'}</h1>
          <p className="mt-2 text-sm text-muted">
            {filters.view === 'trash' ? 'Restore documents you still need.' : 'Write, share, and shape ideas together.'}
          </p>
        </div>
        {canCreate(user) && filters.view === 'active' && (
          <Button onClick={() => setCreate(true)}>
            <FilePlus2 className="size-4" />
            New document
          </Button>
        )}
      </header>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <div className="relative min-w-60 flex-1">
          <Search className="absolute left-3 top-3 size-4 text-muted" />
          <Input
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search documents"
            aria-label="Search documents"
          />
        </div>
        {filters.view === 'active' && (
          <Button
            variant={filters.starred ? 'primary' : 'secondary'}
            size="sm"
            aria-pressed={filters.starred}
            onClick={() => setFilter('starred', filters.starred ? null : 'true')}
          >
            <Star className={cn('size-3.5', filters.starred && 'fill-current')} />
            Starred
          </Button>
        )}
        <Select value={filters.sort} onChange={(e) => setFilter('sort', e.target.value)} aria-label="Sort documents">
          <option value="updatedAt">Last modified</option>
          <option value="lastOpenedAt">Last opened</option>
          <option value="createdAt">Created</option>
          <option value="title">Title</option>
        </Select>
        <IconButton
          label={`Sort ${filters.order === 'asc' ? 'descending' : 'ascending'}`}
          onClick={() => setFilter('order', filters.order === 'asc' ? 'desc' : 'asc')}
        >
          <ArrowDownAZ className={cn('size-4 transition-transform', filters.order === 'desc' && 'rotate-180')} />
        </IconButton>
        <Segmented
          value={display}
          onChange={(value) => {
            setDisplay(value)
            localStorage.setItem(`northstar-document-view-${user?.id}`, value)
          }}
          label="Document view"
          options={[
            { value: 'grid', label: 'Grid', icon: <Grid2X2 className="size-3.5" /> },
            { value: 'list', label: 'List', icon: <List className="size-3.5" /> },
          ]}
        />
        <Button
          variant="ghost"
          onClick={() => {
            setParams((current) => {
              const next = new URLSearchParams(current)
              if (filters.view === 'active') {
                next.set('view', 'trash')
                next.delete('starred')
              } else {
                next.set('view', 'active')
              }
              return next
            })
          }}
        >
          {filters.view === 'active' ? <Trash2 className="size-4" /> : <FileText className="size-4" />}
          {filters.view === 'active' ? 'Trash' : 'All documents'}
        </Button>
      </div>
      {documents.isLoading ? (
        <DocumentSkeleton view={display} />
      ) : items.length ? (
        <>
          {display === 'grid' ? (
            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {items.map((doc, index) => (
                <DocumentCard
                  key={doc.id}
                  doc={doc}
                  index={index}
                  menuOpen={openMenuId === doc.id}
                  onToggleMenu={() => setOpenMenuId((current) => current === doc.id ? null : doc.id)}
                  onCloseMenu={() => setOpenMenuId(null)}
                  canDuplicate={canCreate(user)}
                  onAction={(type) => handleAction(doc, type)}
                />
              ))}
            </div>
          ) : (
            <DocumentTable
              documents={items}
              openMenuId={openMenuId}
              onToggleMenu={(id) => setOpenMenuId((current) => current === id ? null : id)}
              onCloseMenu={() => setOpenMenuId(null)}
              canDuplicate={canCreate(user)}
              onAction={handleAction}
            />
          )}
          {documents.hasNextPage && (
            <div className="mt-8 flex justify-center">
              <Button variant="secondary" disabled={documents.isFetchingNextPage} onClick={() => void documents.fetchNextPage()}>
                {documents.isFetchingNextPage ? 'Loading more…' : 'Load more documents'}
              </Button>
            </div>
          )}
        </>
      ) : (
        <Card className="mt-6">
          <EmptyState
            icon={filters.view === 'trash' ? Trash2 : filters.starred ? Star : FileText}
            title={
              debounced
                ? 'No matching documents'
                : filters.view === 'trash'
                  ? 'Trash is empty'
                  : filters.starred
                    ? 'No starred documents'
                    : 'Create your first document'
            }
            description={
              debounced
                ? 'Try another title or phrase.'
                : filters.view === 'trash'
                  ? 'Deleted documents will wait here for restoration.'
                  : filters.starred
                    ? 'Star important documents to keep them easy to reach.'
                    : canCreate(user)
                      ? 'Start with a blank page and invite your team when you are ready.'
                      : 'Documents shared with you will appear here.'
            }
            action={
              !debounced && filters.view === 'active' && !filters.starred && canCreate(user) && (
                <Button onClick={() => setCreate(true)}>
                  <Plus className="size-4" />
                  New document
                </Button>
              )
            }
          />
        </Card>
      )}
      <CreateDocumentModal open={create} onClose={() => setCreate(false)} onCreate={(body) => createDoc.mutate(body)} pending={createDoc.isPending} />
      <RenameModal document={rename} onClose={() => setRename(null)} onRename={(title) => rename && mutateDoc.mutate({ type: 'rename', doc: rename, title })} pending={mutateDoc.isPending} />
    </div>
  )
}

function DocumentCard({
  doc,
  index,
  menuOpen,
  onToggleMenu,
  onCloseMenu,
  canDuplicate,
  onAction,
}: {
  doc: DocumentSummary
  index: number
  menuOpen: boolean
  onToggleMenu: () => void
  onCloseMenu: () => void
  canDuplicate: boolean
  onAction: (type: 'star' | 'duplicate' | 'trash' | 'restore' | 'rename') => void
}) {
  const menuRef = useDismissibleLayer(menuOpen, onCloseMenu)
  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: Math.min(index * 0.025, 0.18) }}
      className="group relative"
    >
      <Link to={`/documents/${doc.id}/edit`} className="block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
        <Card interactive className="h-56 overflow-hidden">
          <div className="h-24 border-b border-line bg-gradient-to-br from-brand-soft via-panel to-canvas p-4">
            <FileText className="size-7 text-brand" />
          </div>
          <div className="p-4 pr-12">
            <h2 className="truncate font-semibold group-hover:text-brand">{doc.title}</h2>
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted">{doc.excerpt || 'A blank page ready for ideas.'}</p>
            <p className="mt-3 text-[11px] text-muted">{relativeTime(doc.updatedAt)} · {doc.owner?.displayName ?? 'Owner'}</p>
          </div>
        </Card>
      </Link>
      <div ref={menuRef}>
        <IconButton
          label={`Actions for ${doc.title}`}
          size="icon-sm"
          variant="secondary"
          onClick={onToggleMenu}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          className={cn(
            'absolute right-3 top-[7.2rem] bg-panel/90 text-muted shadow-sm transition-opacity hover:text-ink group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100',
            menuOpen ? 'opacity-100' : 'opacity-0',
          )}
        >
          <MoreHorizontal className="size-4" />
        </IconButton>
        {menuOpen && (
          <ActionMenu
            doc={doc}
            canDuplicate={canDuplicate}
            onAction={onAction}
            className="right-3 top-[9.4rem]"
          />
        )}
      </div>
      {doc.isStarred && <Star className="pointer-events-none absolute right-4 top-4 size-4 fill-amber-400 text-amber-400" aria-hidden="true" />}
    </motion.article>
  )
}

function ActionMenu({
  doc,
  canDuplicate,
  onAction,
  className,
}: {
  doc: DocumentSummary
  canDuplicate: boolean
  onAction: (type: 'star' | 'duplicate' | 'trash' | 'restore' | 'rename') => void
  className?: string
}) {
  return (
    <MenuPopover label={`Actions for ${doc.title}`} className={cn('absolute z-20 w-44', className)}>
      {!doc.isDeleted && (
        <>
          <MenuItemButton onClick={() => onAction('star')} icon={Star}>{doc.isStarred ? 'Unstar' : 'Star'}</MenuItemButton>
          {canOwn(doc.effectivePermission) && <MenuItemButton onClick={() => onAction('rename')} icon={FileText}>Rename</MenuItemButton>}
          {canDuplicate && <MenuItemButton onClick={() => onAction('duplicate')} icon={Copy}>Duplicate</MenuItemButton>}
          {canOwn(doc.effectivePermission) && <MenuItemButton onClick={() => onAction('trash')} icon={Trash2} danger>Move to trash</MenuItemButton>}
        </>
      )}
      {doc.isDeleted && canOwn(doc.effectivePermission) && (
        <MenuItemButton onClick={() => onAction('restore')} icon={ArchiveRestore}>Restore</MenuItemButton>
      )}
    </MenuPopover>
  )
}

function DocumentTable({
  documents,
  openMenuId,
  onToggleMenu,
  onCloseMenu,
  canDuplicate,
  onAction,
}: {
  documents: DocumentSummary[]
  openMenuId: string | null
  onToggleMenu: (id: string) => void
  onCloseMenu: () => void
  canDuplicate: boolean
  onAction: (doc: DocumentSummary, type: 'star' | 'duplicate' | 'trash' | 'restore' | 'rename') => void
}) {
  return (
    <Card className="mt-6 overflow-visible">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line bg-canvas text-xs font-semibold uppercase tracking-wide text-muted">
            <tr>
              <th scope="col" className="px-5 py-3">Name</th>
              <th scope="col" className="px-4 py-3">Owner</th>
              <th scope="col" className="px-4 py-3">Modified</th>
              <th scope="col" className="px-4 py-3">Access</th>
              <th scope="col" className="w-16 px-4 py-3"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {documents.map((doc) => (
              <DocumentTableRow
                key={doc.id}
                doc={doc}
                menuOpen={openMenuId === doc.id}
                onToggleMenu={() => onToggleMenu(doc.id)}
                onCloseMenu={onCloseMenu}
                canDuplicate={canDuplicate}
                onAction={(action) => onAction(doc, action)}
              />
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

function DocumentTableRow({
  doc,
  menuOpen,
  onToggleMenu,
  onCloseMenu,
  canDuplicate,
  onAction,
}: {
  doc: DocumentSummary
  menuOpen: boolean
  onToggleMenu: () => void
  onCloseMenu: () => void
  canDuplicate: boolean
  onAction: (type: 'star' | 'duplicate' | 'trash' | 'restore' | 'rename') => void
}) {
  const menuRef = useDismissibleLayer(menuOpen, onCloseMenu)
  return (
    <tr className="border-b border-line/70 last:border-0 hover:bg-canvas/60">
      <td className="px-5 py-3">
        <Link className="flex items-center gap-3 font-medium hover:text-brand" to={`/documents/${doc.id}/edit`}>
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-blue-500/10 text-blue-600"><FileText className="size-4" /></span>
          <span className="max-w-md truncate">{doc.title}</span>
          {doc.isStarred && <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" />}
        </Link>
      </td>
      <td className="px-4 text-muted">{doc.owner?.displayName ?? 'Owner'}</td>
      <td className="px-4 text-muted">{relativeTime(doc.updatedAt)}</td>
      <td className="px-4 capitalize text-muted">{doc.effectivePermission}</td>
      <td className="relative px-4">
        <div ref={menuRef} className="relative inline-block">
          <IconButton label={`Actions for ${doc.title}`} aria-expanded={menuOpen} aria-haspopup="menu" onClick={onToggleMenu}>
            <MoreHorizontal className="size-4" />
          </IconButton>
          {menuOpen && (
            <ActionMenu
              doc={doc}
              canDuplicate={canDuplicate}
              onAction={onAction}
              className="right-0 top-10"
            />
          )}
        </div>
      </td>
    </tr>
  )
}

function CreateDocumentModal({ open, onClose, onCreate, pending }: { open: boolean; onClose: () => void; onCreate: (body: { title?: string; pageSize: 'a4' | 'letter' }) => void; pending: boolean }) {
  const [title, setTitle] = useState('')
  const [pageSize, setPageSize] = useState<'a4' | 'letter'>('a4')
  useEffect(() => {
    if (!open) {
      setTitle('')
      setPageSize('a4')
    }
  }, [open])
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New document"
      description="Start with a clean page. You can share it after opening."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={pending} onClick={() => onCreate({ title: title.trim() || undefined, pageSize })}>Create document</Button>
        </>
      }
    >
      <label className="grid gap-1.5 text-sm font-medium">
        Title
        <Input autoFocus maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Untitled document" />
      </label>
      <fieldset className="mt-5">
        <legend className="text-sm font-medium">Page size</legend>
        <div className="mt-2 grid grid-cols-2 gap-3">
          {(['a4', 'letter'] as const).map((size) => (
            <InteractiveButton
              key={size}
              onClick={() => setPageSize(size)}
              className={cn('rounded-xl border p-4 text-left transition-colors', pageSize === size ? 'border-brand bg-brand-soft ring-1 ring-brand' : 'border-line hover:bg-canvas')}
            >
              <span className="block font-semibold uppercase">{size}</span>
              <span className="text-xs text-muted">{size === 'a4' ? '210 × 297 mm' : '8.5 × 11 in'}</span>
            </InteractiveButton>
          ))}
        </div>
      </fieldset>
    </Modal>
  )
}

function RenameModal({ document, onClose, onRename, pending }: { document: DocumentSummary | null; onClose: () => void; onRename: (title: string) => void; pending: boolean }) {
  const [title, setTitle] = useState('')
  useEffect(() => setTitle(document?.title ?? ''), [document])
  return (
    <Modal
      open={Boolean(document)}
      onClose={onClose}
      title="Rename document"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={pending || !title.trim()} onClick={() => onRename(title.trim())}>Save</Button>
        </>
      }
    >
      <label className="grid gap-1.5 text-sm font-medium">
        Title
        <Input autoFocus maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
    </Modal>
  )
}

function DocumentSkeleton({ view }: { view: View }) {
  return (
    <div className={cn('mt-6 gap-4', view === 'grid' ? 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4' : 'space-y-2')}>
      {Array.from({ length: 8 }).map((_, i) => (
        <Card key={i} className="p-4">
          <Skeleton className={view === 'grid' ? 'h-24 w-full' : 'h-10 w-full'} />
          <Skeleton className="mt-3 h-4 w-2/3" />
        </Card>
      ))}
    </div>
  )
}
