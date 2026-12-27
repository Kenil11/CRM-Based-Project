import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import Link from '@tiptap/extension-link'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import {
  ArchiveRestore, ArrowLeft, ArrowRight, Bold, CheckSquare, GripVertical, ImagePlus,
  Italic, Link2, List, Pin, PinOff, Plus, Search, Share2, StickyNote, Strikethrough,
  Trash2, Underline as UnderlineIcon,
} from 'lucide-react'
import { api, ApiError, uploadImage } from '../../core/api'
import { useAuth } from '../../core/auth'
import { keys, queryClient } from '../../core/query'
import { canCreate, canEdit, canOwn, type NoteColor, type NoteDetail, type NoteSummary, type Page } from '../../core/types'
import { useToast } from '../../core/toast'
import { Button, Card, EmptyState, ErrorState, Input, InteractiveButton, LoadingState, Modal, PageHeader, Skeleton } from '../../components/ui'
import { cn, relativeTime } from '../../lib/utils'
import { ResizableImage } from '../documents/editor-extensions'
import { PlanTimeButton } from '../calendar/PlanTimeButton'
import { NoteShareDialog } from './NoteShareDialog'

const colors: NoteColor[] = ['yellow', 'blue', 'green', 'pink', 'purple', 'orange', 'gray']
const channelName = 'northstar-workspace'
type NoteSaveState = 'Saved' | 'Saving' | 'Error'

export default function NotesPage() {
  const { user } = useAuth()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState(params.get('search') ?? '')
  const [debounced, setDebounced] = useState(search)
  const [selectedColors, setSelectedColors] = useState<NoteColor[]>([])
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dropTargetId, setDropTargetId] = useState<string | null>(null)

  const openId = params.get('open')
  const viewMode = params.get('view') === 'trash' ? 'trash' : 'active'
  const filters = useMemo(
    () => ({ search: debounced, colors: selectedColors.join(','), view: viewMode }),
    [debounced, selectedColors, viewMode],
  )

  useEffect(() => { document.title = `${viewMode === 'trash' ? 'Trash' : 'Sticky Notes'} · Northstar Workspace` }, [viewMode])
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search.trim()), 300)
    return () => clearTimeout(timer)
  }, [search])

  const notes = useInfiniteQuery({
    queryKey: keys.notes(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const qs = new URLSearchParams({ view: filters.view, limit: '50', sort: 'board', order: 'asc' })
      if (filters.search) qs.set('search', filters.search)
      if (filters.colors) qs.set('colors', filters.colors)
      if (pageParam) qs.set('cursor', pageParam)
      return api<Page<NoteSummary>>(`/notes?${qs}`)
    },
    getNextPageParam: (lastPage) => lastPage.pageInfo.nextCursor ?? undefined,
    refetchInterval: 30_000,
  })

  useEffect(() => {
    const channel = new BroadcastChannel(channelName)
    const sourceTabId = getTabId()
    channel.onmessage = (event: MessageEvent<{ type: string; noteId: string; revision: number; sourceTabId: string }>) => {
      if (event.data.sourceTabId !== sourceTabId) {
        void queryClient.invalidateQueries({ queryKey: ['notes'] })
        void queryClient.invalidateQueries({ queryKey: keys.note(event.data.noteId) })
        void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      }
    }
    return () => channel.close()
  }, [])

  const items = useMemo(
    () => notes.data?.pages.flatMap((page) => page.items) ?? [],
    [notes.data],
  )
  const pinnedNotes = useMemo(() => items.filter((note) => note.isPinned), [items])
  const unpinnedNotes = useMemo(() => items.filter((note) => !note.isPinned), [items])

  const create = useMutation({
    mutationFn: () => api<{ note: NoteDetail }>('/notes', { method: 'POST', body: {} }),
    onSuccess: ({ note }) => {
      void queryClient.invalidateQueries({ queryKey: ['notes'] })
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      setParams((current) => {
        const next = new URLSearchParams(current)
        next.set('open', note.id)
        return next
      })
      broadcast('note-updated', note)
    },
    onError: (error: Error) => toast.push({ title: 'Could not create note', description: error.message, tone: 'error' }),
  })

  const reorder = useMutation({
    mutationFn: ({ note, beforeId, afterId }: { note: NoteSummary; beforeId: string | null; afterId: string | null }) =>
      api<{ note: NoteDetail; rebalanced: boolean }>('/notes/reorder', {
        method: 'POST',
        body: { noteId: note.id, revision: note.revision, isPinned: note.isPinned, beforeId, afterId },
      }),
    onSuccess: ({ note }) => {
      void queryClient.invalidateQueries({ queryKey: ['notes'] })
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      broadcast('note-updated', note)
    },
    onError: (error: Error) => {
      void queryClient.invalidateQueries({ queryKey: ['notes'] })
      toast.push({ title: 'Could not reorder note', description: error.message, tone: 'error' })
    },
  })

  const togglePin = useMutation({
    mutationFn: (note: NoteSummary) =>
      api<{ note: NoteDetail }>(`/notes/${note.id}`, {
        method: 'PATCH',
        body: { revision: note.revision, isPinned: !note.isPinned },
      }),
    onSuccess: ({ note }) => {
      void queryClient.invalidateQueries({ queryKey: ['notes'] })
      void queryClient.invalidateQueries({ queryKey: keys.note(note.id) })
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      broadcast('note-updated', note)
      toast.push({ title: note.isPinned ? 'Note pinned' : 'Note unpinned' })
    },
    onError: (error: Error) => {
      void queryClient.invalidateQueries({ queryKey: ['notes'] })
      toast.push({ title: 'Could not update pin state', description: error.message, tone: 'error' })
    },
  })

  const restoreFromTrash = useMutation({
    mutationFn: (note: NoteSummary) =>
      api<{ note: NoteDetail }>(`/notes/${note.id}/restore`, {
        method: 'POST',
        body: { revision: note.revision },
      }),
    onSuccess: ({ note }) => {
      void queryClient.invalidateQueries({ queryKey: ['notes'] })
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      broadcast('note-restored', note)
      toast.push({ title: 'Note restored' })
    },
    onError: (error: Error) => toast.push({ title: 'Could not restore note', description: error.message, tone: 'error' }),
  })

  function moveInGroup(group: NoteSummary[], fromIndex: number, toIndex: number) {
    if (fromIndex < 0 || toIndex < 0 || toIndex >= group.length || fromIndex === toIndex) return
    const moved = group[fromIndex]
    const reordered = [...group]
    reordered.splice(fromIndex, 1)
    reordered.splice(toIndex, 0, moved)
    const newIndex = reordered.findIndex((item) => item.id === moved.id)
    const afterId = newIndex > 0 ? reordered[newIndex - 1].id : null
    const beforeId = newIndex < reordered.length - 1 ? reordered[newIndex + 1].id : null
    reorder.mutate({ note: moved, beforeId, afterId })
  }

  function openNote(noteId: string) {
    setParams((current) => {
      const next = new URLSearchParams(current)
      next.set('open', noteId)
      return next
    })
  }

  if (notes.isError) return <ErrorState retry={() => notes.refetch()} />

  const showGrouped = viewMode === 'active' && pinnedNotes.length > 0 && unpinnedNotes.length > 0

  return (
    <div className="mx-auto max-w-[96rem] p-7 lg:p-10">
      <PageHeader
        tool="notes"
        icon={StickyNote}
        title={viewMode === 'trash' ? 'Notes Trash' : 'Sticky Notes'}
        description={viewMode === 'trash' ? 'Restore deleted sticky notes back to your board.' : 'A bright little board for things you don’t want to lose.'}
        actions={canCreate(user) && viewMode === 'active' && (
          <Button onClick={() => create.mutate()} disabled={create.isPending}>
            <Plus className="size-4" />
            New note
          </Button>
        )}
      />
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <div className="relative min-w-60 flex-1">
          <Search className="absolute left-3 top-3 size-4 text-muted" />
          <Input
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notes"
            aria-label="Search notes"
          />
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-line bg-panel p-1.5" role="group" aria-label="Filter by color">
          {colors.map((color) => (
            <InteractiveButton
              key={color}
              hoverScale={1.12}
              tapScale={0.92}
              onClick={() => setSelectedColors((current) => current.includes(color) ? current.filter((item) => item !== color) : [...current, color])}
              className={cn(
                'size-6 rounded-full border-2',
                selectedColors.includes(color) ? 'border-brand ring-2 ring-brand/20' : 'border-panel',
              )}
              style={{ background: `var(--note-${color})` }}
              aria-label={`${selectedColors.includes(color) ? 'Remove' : 'Add'} ${color} filter`}
              aria-pressed={selectedColors.includes(color)}
            />
          ))}
        </div>
        <Button
          variant="ghost"
          onClick={() => setParams((current) => {
            const next = new URLSearchParams(current)
            next.set('view', viewMode === 'active' ? 'trash' : 'active')
            next.delete('open')
            return next
          })}
        >
          {viewMode === 'active' ? <Trash2 className="size-4" /> : <StickyNote className="size-4" />}
          {viewMode === 'active' ? 'Trash' : 'Board'}
        </Button>
      </div>
      {notes.isLoading ? (
        <NotesSkeleton />
      ) : items.length ? (
        <div className="mt-7 space-y-8">
          {pinnedNotes.length > 0 && (
            <section aria-label={showGrouped ? 'Pinned notes' : undefined}>
              {showGrouped && <h2 className="mb-3 font-display text-xl font-semibold">Pinned</h2>}
              <NoteGrid
                group={pinnedNotes}
                viewMode={viewMode}
                draggingId={draggingId}
                dropTargetId={dropTargetId}
                onDragStart={setDraggingId}
                onDragHover={setDropTargetId}
                onDrop={(fromId, toId) => {
                  const fromIdx = pinnedNotes.findIndex((item) => item.id === fromId)
                  const toIdx = pinnedNotes.findIndex((item) => item.id === toId)
                  moveInGroup(pinnedNotes, fromIdx, toIdx)
                  setDraggingId(null)
                  setDropTargetId(null)
                }}
                onDragEnd={() => { setDraggingId(null); setDropTargetId(null) }}
                onMove={(index, delta) => moveInGroup(pinnedNotes, index, index + delta)}
                onTogglePin={(note) => togglePin.mutate(note)}
                onRestore={(note) => restoreFromTrash.mutate(note)}
                onOpen={openNote}
              />
            </section>
          )}
          {unpinnedNotes.length > 0 && (
            <section aria-label={showGrouped ? 'Other notes' : undefined}>
              {showGrouped && <h2 className="mb-3 font-display text-xl font-semibold">Others</h2>}
              <NoteGrid
                group={unpinnedNotes}
                viewMode={viewMode}
                draggingId={draggingId}
                dropTargetId={dropTargetId}
                onDragStart={setDraggingId}
                onDragHover={setDropTargetId}
                onDrop={(fromId, toId) => {
                  const fromIdx = unpinnedNotes.findIndex((item) => item.id === fromId)
                  const toIdx = unpinnedNotes.findIndex((item) => item.id === toId)
                  moveInGroup(unpinnedNotes, fromIdx, toIdx)
                  setDraggingId(null)
                  setDropTargetId(null)
                }}
                onDragEnd={() => { setDraggingId(null); setDropTargetId(null) }}
                onMove={(index, delta) => moveInGroup(unpinnedNotes, index, index + delta)}
                onTogglePin={(note) => togglePin.mutate(note)}
                onRestore={(note) => restoreFromTrash.mutate(note)}
                onOpen={openNote}
              />
            </section>
          )}
          {notes.hasNextPage && (
            <div className="flex justify-center pt-2">
              <Button variant="secondary" disabled={notes.isFetchingNextPage} onClick={() => void notes.fetchNextPage()}>
                {notes.isFetchingNextPage ? 'Loading more…' : 'Load more notes'}
              </Button>
            </div>
          )}
        </div>
      ) : (
        <Card className="mt-7">
          <EmptyState
            icon={StickyNote}
            title={debounced || selectedColors.length ? 'No matching notes' : viewMode === 'trash' ? 'Trash is empty' : 'Your board is open'}
            description={
              debounced || selectedColors.length
                ? 'Clear a filter or try a different search.'
                : viewMode === 'trash'
                  ? 'Deleted notes will wait here for restoration.'
                  : canCreate(user)
                    ? 'Add a note for a thought, task, or image worth keeping.'
                    : 'Notes shared with you will appear here.'
            }
            action={
              viewMode === 'active' && canCreate(user) && !debounced && !selectedColors.length && (
                <Button onClick={() => create.mutate()}>
                  <Plus className="size-4" />
                  Create note
                </Button>
              )
            }
          />
        </Card>
      )}
      {openId && (
        <NoteEditor
          noteId={openId}
          onClose={() => setParams((current) => {
            const next = new URLSearchParams(current)
            next.delete('open')
            return next
          })}
        />
      )}
    </div>
  )
}

function NoteGrid({
  group,
  viewMode,
  draggingId,
  dropTargetId,
  onDragStart,
  onDragHover,
  onDrop,
  onDragEnd,
  onMove,
  onTogglePin,
  onRestore,
  onOpen,
}: {
  group: NoteSummary[]
  viewMode: 'active' | 'trash'
  draggingId: string | null
  dropTargetId: string | null
  onDragStart: (id: string) => void
  onDragHover: (id: string | null) => void
  onDrop: (fromId: string, toId: string) => void
  onDragEnd: () => void
  onMove: (index: number, delta: -1 | 1) => void
  onTogglePin: (note: NoteSummary) => void
  onRestore: (note: NoteSummary) => void
  onOpen: (noteId: string) => void
}) {
  const { user } = useAuth()
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] gap-6">
      {group.map((note, index) => {
        const editable = viewMode === 'active' && canEdit(note.effectivePermission, user)
        const canRestore = viewMode === 'trash' && canOwn(note.effectivePermission)
        return (
          <NoteCard
            key={note.id}
            note={note}
            index={index}
            total={group.length}
            editable={editable}
            canRestore={canRestore}
            isDragging={draggingId === note.id}
            isDropTarget={dropTargetId === note.id && draggingId !== note.id}
            onDragStart={() => onDragStart(note.id)}
            onDragOver={() => onDragHover(note.id)}
            onDrop={() => { if (draggingId) onDrop(draggingId, note.id) }}
            onDragEnd={onDragEnd}
            onMoveEarlier={() => onMove(index, -1)}
            onMoveLater={() => onMove(index, 1)}
            onTogglePin={() => onTogglePin(note)}
            onRestore={() => onRestore(note)}
            onOpen={() => onOpen(note.id)}
          />
        )
      })}
    </div>
  )
}

function NoteCard({
  note,
  index,
  total,
  editable,
  canRestore,
  isDragging,
  isDropTarget,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onMoveEarlier,
  onMoveLater,
  onTogglePin,
  onRestore,
  onOpen,
}: {
  note: NoteSummary
  index: number
  total: number
  editable: boolean
  canRestore: boolean
  isDragging: boolean
  isDropTarget: boolean
  onDragStart: () => void
  onDragOver: () => void
  onDrop: () => void
  onDragEnd: () => void
  onMoveEarlier: () => void
  onMoveLater: () => void
  onTogglePin: () => void
  onRestore: () => void
  onOpen: () => void
}) {
  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.03, 0.2), duration: 0.2 }}
      draggable={editable}
      onDragStart={(e) => {
        const dt = (e as unknown as DragEvent).dataTransfer
        if (dt) dt.effectAllowed = 'move'
        onDragStart()
      }}
      onDragOver={(e) => {
        if (!editable) return
        e.preventDefault()
        onDragOver()
      }}
      onDrop={(e) => {
        if (!editable) return
        e.preventDefault()
        onDrop()
      }}
      onDragEnd={onDragEnd}
      className={cn(
        'sticky-note group relative flex min-h-56 flex-col justify-between p-5 text-slate-900',
        isDragging && 'opacity-50',
        isDropTarget && 'ring-2 ring-brand ring-offset-2 ring-offset-canvas',
      )}
      style={{ background: `var(--note-${note.color})`, rotate: index % 3 === 0 ? -0.7 : index % 3 === 1 ? 0.6 : 0 }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {editable && (
            <span className="cursor-grab text-slate-600/70 active:cursor-grabbing" title="Drag to reorder" aria-hidden="true">
              <GripVertical className="size-4" />
            </span>
          )}
          {note.isPinned && <Pin className="size-4 rotate-45 fill-slate-700/20 text-slate-700" aria-label="Pinned" />}
        </div>
        <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
          {editable && total > 1 && (
            <>
              <CardAction label="Move note earlier" disabled={index === 0} onClick={onMoveEarlier}>
                <ArrowLeft className="size-3.5" />
              </CardAction>
              <CardAction label="Move note later" disabled={index === total - 1} onClick={onMoveLater}>
                <ArrowRight className="size-3.5" />
              </CardAction>
            </>
          )}
          {editable && (
            <CardAction label={note.isPinned ? 'Unpin note' : 'Pin note'} onClick={onTogglePin}>
              {note.isPinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
            </CardAction>
          )}
          {canRestore && (
            <CardAction label="Restore note" onClick={onRestore}>
              <ArchiveRestore className="size-3.5" />
            </CardAction>
          )}
        </div>
      </div>
      <InteractiveButton
        hoverScale={1.005}
        tapScale={0.99}
        onClick={onOpen}
        className="my-3 flex-1 rounded-lg text-left focus-visible:ring-slate-900"
      >
        <p className="line-clamp-5 whitespace-pre-wrap text-[15px] font-medium leading-6">
          {note.plainText || <em className="text-slate-600">Empty note</em>}
        </p>
      </InteractiveButton>
      <div className="flex items-center justify-between gap-2 pr-5 text-xs text-slate-700">
        <span>{note.owner?.displayName ?? 'Owner'}, {relativeTime(note.updatedAt)}</span>
        {note.imageCount > 0 && <span>{note.imageCount} image{note.imageCount > 1 ? 's' : ''}</span>}
      </div>
    </motion.article>
  )
}

function CardAction({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <InteractiveButton
      title={label}
      aria-label={label}
      disabled={disabled}
      hoverScale={1.08}
      tapScale={0.9}
      onClick={(e) => { e.stopPropagation(); onClick() }}
      className="grid size-7 place-items-center rounded-md text-slate-700 hover:bg-slate-900/10 focus-visible:ring-slate-900"
    >
      {children}
    </InteractiveButton>
  )
}

function normalizeNoteContent(content: Record<string, unknown>): Record<string, unknown> {
  const visit = (node: Record<string, unknown>): Record<string, unknown> => {
    const next: Record<string, unknown> = { ...node }
    if (node.type === 'image' && node.attrs && typeof node.attrs === 'object') {
      const attrs = node.attrs as Record<string, unknown>
      const url = attrs.src ?? attrs.secureUrl
      next.attrs = { ...attrs, ...(url ? { src: url, secureUrl: url } : {}) }
    }
    if (Array.isArray(node.content)) {
      next.content = node.content.map((child) => child && typeof child === 'object' ? visit(child as Record<string, unknown>) : child)
    }
    return next
  }
  return visit(content)
}

function NoteEditor({ noteId, onClose }: { noteId: string; onClose: () => void }) {
  const detail = useQuery({
    queryKey: keys.note(noteId),
    queryFn: () => api<{ note: NoteDetail }>(`/notes/${noteId}`),
    retry: false,
  })
  if (detail.isLoading) return <Modal open onClose={onClose} title="Opening note"><LoadingState /></Modal>
  if (detail.isError || !detail.data) {
    return <Modal open onClose={onClose} title="Note unavailable"><ErrorState description="It may have been deleted or your access changed." /></Modal>
  }
  return <NoteEditorReady key={noteId} initial={detail.data.note} onClose={onClose} />
}

function NoteEditorReady({ initial, onClose }: { initial: NoteDetail; onClose: () => void }) {
  const { user } = useAuth()
  const toast = useToast()
  const editable = !initial.isDeleted && canEdit(initial.effectivePermission, user)

  const [note, setNote] = useState(initial)
  const [saveState, setSaveState] = useState<NoteSaveState>('Saved')
  const [share, setShare] = useState(false)
  const [linkOpen, setLinkOpen] = useState(false)
  const [imageOpen, setImageOpen] = useState(false)
  const [conflict, setConflict] = useState<{ local: Record<string, unknown>; current: NoteDetail } | null>(null)

  const revision = useRef(initial.revision)
  const timer = useRef<number | undefined>(undefined)
  const dirtyRef = useRef(false)
  const pendingContentRef = useRef<Record<string, unknown> | null>(null)

  const patch = useMutation({
    mutationFn: async (body: { content?: Record<string, unknown>; color?: NoteColor; isPinned?: boolean; forceRevision?: number }) => {
      const res = await api<{ note: NoteDetail }>(`/notes/${initial.id}`, {
        method: 'PATCH',
        body: {
          ...(body.content ? { content: body.content } : {}),
          ...(body.color ? { color: body.color } : {}),
          ...(typeof body.isPinned === 'boolean' ? { isPinned: body.isPinned } : {}),
          revision: body.forceRevision ?? revision.current,
        },
      })
      revision.current = res.note.revision
      queryClient.setQueryData(keys.note(res.note.id), { note: res.note })
      void queryClient.invalidateQueries({ queryKey: ['notes'] })
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      broadcast('note-updated', res.note)
      return res
    },
    onSuccess: ({ note: next }) => {
      dirtyRef.current = Boolean(pendingContentRef.current)
      setNote(next)
      setSaveState(pendingContentRef.current ? 'Saving' : 'Saved')
    },
    onError: (error, variables) => {
      setSaveState('Error')
      if (error instanceof ApiError && error.code === 'CONFLICT' && variables.content) {
        const current = error.details?.current as NoteDetail | undefined
        if (current) {
          setConflict({ local: variables.content, current })
          return
        }
      }
      toast.push({ title: 'Note could not be saved', description: error instanceof Error ? error.message : 'Try again.', tone: 'error' })
    },
  })

  const mutateNote = useCallback((body: { content?: Record<string, unknown>; color?: NoteColor; isPinned?: boolean; forceRevision?: number }) => {
    const payload = { ...body }
    if (!payload.content && pendingContentRef.current) {
      window.clearTimeout(timer.current)
      payload.content = pendingContentRef.current
      pendingContentRef.current = null
    }
    setSaveState('Saving')
    patch.mutate(payload)
  }, [patch])

  const editor = useEditor({
    editable,
    content: normalizeNoteContent(initial.content),
    extensions: [
      StarterKit.configure({ heading: false, codeBlock: false, blockquote: false, orderedList: false }),
      Underline,
      Link.configure({ openOnClick: false }),
      TaskList,
      TaskItem.configure({ nested: true }),
      ResizableImage,
    ],
    onUpdate: ({ editor: active }) => {
      if (!editable) return
      const json = active.getJSON() as Record<string, unknown>
      dirtyRef.current = true
      pendingContentRef.current = json
      setSaveState('Saving')
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        pendingContentRef.current = null
        patch.mutate({ content: json })
      }, 700)
    },
    editorProps: { attributes: { class: 'min-h-48', 'aria-label': 'Note content' } },
  }, [initial.id, editable])

  useEffect(() => {
    if (!dirtyRef.current && initial.revision > revision.current) {
      revision.current = initial.revision
      setNote(initial)
      if (editor && !editor.isDestroyed) {
        editor.commands.setContent(normalizeNoteContent(initial.content), false)
      }
    }
  }, [initial, editor])

  const flushPending = useCallback(() => {
    window.clearTimeout(timer.current)
    if (editable && pendingContentRef.current) {
      const content = pendingContentRef.current
      pendingContentRef.current = null
      patch.mutate({ content })
    }
  }, [editable, patch])

  const flushRef = useRef(flushPending)
  flushRef.current = flushPending

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        flushRef.current()
      }
    }
    window.addEventListener('keydown', handler)
    return () => {
      window.removeEventListener('keydown', handler)
      window.clearTimeout(timer.current)
    }
  }, [])

  function handleClose() {
    flushPending()
    onClose()
  }

  const remove = useMutation({
    mutationFn: () => api(`/notes/${note.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      window.clearTimeout(timer.current)
      onClose()
      void queryClient.invalidateQueries({ queryKey: ['notes'] })
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      broadcast('note-deleted', note)
      toast.push({
        title: 'Note deleted',
        description: 'You can undo for 10 seconds.',
        duration: 10_000,
        action: <Button size="sm" variant="secondary" onClick={() => void restore()}>Undo delete</Button>,
      })
    },
    onError: (error: Error) => toast.push({ title: 'Could not delete note', description: error.message, tone: 'error' }),
  })

  async function restore() {
    try {
      const { note: next } = await api<{ note: NoteDetail }>(`/notes/${note.id}/restore`, {
        method: 'POST',
        body: {},
      })
      broadcast('note-restored', next)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['notes'] }),
        queryClient.invalidateQueries({ queryKey: keys.dashboard }),
      ])
      toast.push({ title: 'Note restored' })
    } catch (error) {
      toast.push({ title: 'Undo failed', description: error instanceof Error ? error.message : 'The note remains deleted.', tone: 'error' })
    }
  }

  async function addImage(file: File, alt: string) {
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      throw new Error('Choose a JPEG, PNG, WebP, or GIF no larger than 10 MiB.')
    }
    const image = await uploadImage(file, { resourceType: 'note', resourceId: note.id })
    editor?.chain().focus().setImage({
      src: image.secure_url,
      secureUrl: image.secure_url,
      alt,
      width: image.width,
      height: image.height,
      publicId: image.public_id,
    } as Record<string, unknown> as { src: string; alt: string }).run()
    toast.push({ title: 'Image added to note' })
  }

  const restoreModalNote = useMutation({
    mutationFn: () => api<{ note: NoteDetail }>(`/notes/${note.id}/restore`, {
      method: 'POST',
      body: { revision: revision.current },
    }),
    onSuccess: ({ note: next }) => {
      revision.current = next.revision
      setNote(next)
      void queryClient.invalidateQueries({ queryKey: ['notes'] })
      void queryClient.invalidateQueries({ queryKey: keys.note(next.id) })
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      broadcast('note-restored', next)
      toast.push({ title: 'Note restored' })
    },
    onError: (error: Error) => toast.push({ title: 'Could not restore note', description: error.message, tone: 'error' }),
  })

  return (
    <Modal
      open
      onClose={handleClose}
      title="Sticky note"
      description={`${note.isDeleted ? 'In Trash' : editable ? (saveState === 'Saving' ? 'Saving…' : saveState === 'Error' ? 'Save failed' : 'Saved') : 'View only'} · revision ${note.revision}`}
      size="lg"
      footer={
        saveState === 'Error' && editable ? (
          <Button size="sm" variant="secondary" onClick={() => editor && patch.mutate({ content: editor.getJSON() as Record<string, unknown> })}>
            Retry save
          </Button>
        ) : undefined
      }
    >
      <div className="-m-5 min-h-[32rem] rounded-b-2xl p-5 text-slate-900" style={{ background: `var(--note-${note.color})` }}>
        <div className="mb-4 flex flex-wrap items-center gap-1 border-b border-slate-900/10 pb-3">
          <NoteTool label="Bold" active={editor?.isActive('bold')} disabled={!editable} onClick={() => editor?.chain().focus().toggleBold().run()}><Bold /></NoteTool>
          <NoteTool label="Italic" active={editor?.isActive('italic')} disabled={!editable} onClick={() => editor?.chain().focus().toggleItalic().run()}><Italic /></NoteTool>
          <NoteTool label="Underline" active={editor?.isActive('underline')} disabled={!editable} onClick={() => editor?.chain().focus().toggleUnderline().run()}><UnderlineIcon /></NoteTool>
          <NoteTool label="Strikethrough" active={editor?.isActive('strike')} disabled={!editable} onClick={() => editor?.chain().focus().toggleStrike().run()}><Strikethrough /></NoteTool>
          <NoteTool label="Bullet list" active={editor?.isActive('bulletList')} disabled={!editable} onClick={() => editor?.chain().focus().toggleBulletList().run()}><List /></NoteTool>
          <NoteTool label="Checklist" active={editor?.isActive('taskList')} disabled={!editable} onClick={() => editor?.chain().focus().toggleTaskList().run()}><CheckSquare /></NoteTool>
          <NoteTool label="Add link" active={editor?.isActive('link')} disabled={!editable} onClick={() => setLinkOpen(true)}><Link2 /></NoteTool>
          <NoteTool label="Add image" disabled={!editable} onClick={() => setImageOpen(true)}><ImagePlus /></NoteTool>
          <span className="mx-1 h-5 w-px bg-slate-900/10" />
          <div className="flex gap-1" role="group" aria-label="Note color">
            {colors.map((color) => (
              <InteractiveButton
                key={color}
                hoverScale={1.12}
                tapScale={0.92}
                onClick={() => mutateNote({ color })}
                disabled={!editable || patch.isPending}
                aria-pressed={note.color === color}
                className={cn('size-5 rounded-full border-2', note.color === color ? 'border-slate-800 ring-1 ring-slate-800' : 'border-white/80')}
                style={{ background: `var(--note-${color})` }}
                aria-label={`Change color to ${color}`}
              />
            ))}
          </div>
          <span className="ml-auto flex gap-1">
            {!note.isDeleted && (
              <NoteTool label={note.isPinned ? 'Unpin note' : 'Pin note'} disabled={!editable || patch.isPending} onClick={() => mutateNote({ isPinned: !note.isPinned })}>
                {note.isPinned ? <PinOff /> : <Pin />}
              </NoteTool>
            )}
            {!note.isDeleted && <PlanTimeButton type="note" id={note.id} title={note.plainText || 'Sticky note'} onLeave={flushPending} className="size-8 text-slate-700 hover:bg-slate-900/10 hover:text-slate-950" />}
            {canOwn(note.effectivePermission) && !note.isDeleted && (
              <NoteTool label="Share note" onClick={() => setShare(true)}><Share2 /></NoteTool>
            )}
            {canOwn(note.effectivePermission) && !note.isDeleted && (
              <NoteTool label="Delete note" onClick={() => remove.mutate()}><Trash2 /></NoteTool>
            )}
            {canOwn(note.effectivePermission) && note.isDeleted && (
              <Button size="sm" variant="secondary" disabled={restoreModalNote.isPending} onClick={() => restoreModalNote.mutate()}>
                <ArchiveRestore className="size-4" />
                Restore note
              </Button>
            )}
          </span>
        </div>
        <div className="note-editor"><EditorContent editor={editor} /></div>
      </div>

      <NoteLinkDialog
        open={linkOpen}
        initialUrl={String(editor?.getAttributes('link').href ?? '')}
        hasLink={Boolean(editor?.isActive('link'))}
        onClose={() => setLinkOpen(false)}
        onSave={(href) => {
          editor?.chain().focus().extendMarkRange('link').setLink({ href }).run()
          setLinkOpen(false)
        }}
        onRemove={() => {
          editor?.chain().focus().extendMarkRange('link').unsetLink().run()
          setLinkOpen(false)
        }}
      />
      <NoteImageDialog
        open={imageOpen}
        onClose={() => setImageOpen(false)}
        onSave={async (file, alt) => {
          await addImage(file, alt)
          setImageOpen(false)
        }}
      />
      <Modal
        open={Boolean(conflict)}
        onClose={() => setConflict(null)}
        title="This note changed elsewhere"
        description="Choose which version to keep."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                if (!conflict) return
                revision.current = conflict.current.revision
                dirtyRef.current = false
                setNote(conflict.current)
                setSaveState('Saved')
                editor?.commands.setContent(normalizeNoteContent(conflict.current.content))
                setConflict(null)
              }}
            >
              Load newer note
            </Button>
            <Button
              onClick={() => {
                if (!conflict) return
                revision.current = conflict.current.revision
                patch.mutate({ content: conflict.local, forceRevision: conflict.current.revision })
                setConflict(null)
              }}
            >
              Keep my draft
            </Button>
          </>
        }
      >
        <p className="text-sm leading-6 text-muted">
          A change from another tab or collaborator arrived while you were editing. Your local draft is still available.
        </p>
      </Modal>
      <NoteShareDialog note={note} open={share} onClose={() => setShare(false)} />
    </Modal>
  )
}

function NoteLinkDialog({
  open,
  initialUrl,
  hasLink,
  onClose,
  onSave,
  onRemove,
}: {
  open: boolean
  initialUrl: string
  hasLink: boolean
  onClose: () => void
  onSave: (url: string) => void
  onRemove: () => void
}) {
  const [url, setUrl] = useState('https://')
  useEffect(() => {
    if (open) setUrl(initialUrl || 'https://')
  }, [open, initialUrl])
  const valid = /^https:\/\/.+/.test(url.trim()) || /^mailto:.+@.+/.test(url.trim())
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={hasLink ? 'Edit link' : 'Add link'}
      footer={
        <>
          {hasLink && <Button variant="ghost" onClick={onRemove}>Remove link</Button>}
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={!valid} onClick={() => onSave(url.trim())}>Save link</Button>
        </>
      }
    >
      <label className="grid gap-1.5 text-sm font-medium">
        HTTPS or email address
        <Input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com" />
      </label>
    </Modal>
  )
}

function NoteImageDialog({
  open,
  onClose,
  onSave,
}: {
  open: boolean
  onClose: () => void
  onSave: (file: File, alt: string) => Promise<void>
}) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [alt, setAlt] = useState('')
  const [decorative, setDecorative] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) {
      setFile(null)
      setAlt('')
      setDecorative(false)
      setBusy(false)
      setError('')
      if (input.current) input.current.value = ''
    }
  }, [open])

  function onSelectFile(next: File | null) {
    setError('')
    if (!next) { setFile(null); return }
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(next.type) || next.size > 10 * 1024 * 1024) {
      setFile(null)
      setError('Choose a JPEG, PNG, WebP, or GIF image up to 10 MiB.')
      return
    }
    setFile(next)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Attach image"
      description="JPEG, PNG, WebP, or GIF · up to 10 MiB"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            disabled={!file || (!decorative && !alt.trim()) || busy}
            onClick={async () => {
              if (!file) return
              setBusy(true)
              setError('')
              try {
                await onSave(file, decorative ? '' : alt.trim())
              } catch (err) {
                setError(err instanceof Error ? err.message : 'The image could not be uploaded.')
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? 'Uploading…' : 'Insert image'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <input
          ref={input}
          type="file"
          aria-label="Choose image file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={(e) => onSelectFile(e.target.files?.[0] ?? null)}
          className="w-full rounded-lg border border-dashed border-line p-5 text-sm"
        />
        <label className="grid gap-1.5 text-sm font-medium">
          Alt text
          <Input disabled={decorative} value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={300} placeholder="Describe this image" />
        </label>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={decorative} onChange={(e) => setDecorative(e.target.checked)} />
          This image is decorative
        </label>
        {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 text-sm text-danger">{error}</p>}
      </div>
    </Modal>
  )
}

function NoteTool({ label, active, children, ...props }: { label: string; active?: boolean; children: React.ReactNode } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onDrag' | 'onDragStart' | 'onDragEnd' | 'onAnimationStart'>) {
  return (
    <InteractiveButton
      title={label}
      aria-label={label}
      aria-pressed={active}
      hoverScale={1.06}
      tapScale={0.92}
      className={cn('grid size-8 place-items-center rounded-lg text-slate-700 hover:bg-slate-900/10 [&_svg]:size-4', active && 'bg-slate-900/15 text-slate-950')}
      {...props}
    >
      {children}
    </InteractiveButton>
  )
}

function NotesSkeleton() {
  return (
    <div className="mt-7 grid grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] gap-6">
      {[180, 210, 190, 220, 200, 175, 215, 195].map((height, index) => (
        <Skeleton key={index} className="w-full" style={{ height }} />
      ))}
    </div>
  )
}

function getTabId() {
  const key = 'northstar-tab-id'
  let id = sessionStorage.getItem(key)
  if (!id) {
    id = crypto.randomUUID()
    sessionStorage.setItem(key, id)
  }
  return id
}

function broadcast(type: 'note-updated' | 'note-deleted' | 'note-restored', note: { id: string; revision: number }) {
  const channel = new BroadcastChannel(channelName)
  channel.postMessage({ type, noteId: note.id, revision: note.revision, sourceTabId: getTabId() })
  channel.close()
}
