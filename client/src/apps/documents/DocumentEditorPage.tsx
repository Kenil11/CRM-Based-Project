import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import TextStyle from '@tiptap/extension-text-style'
import Color from '@tiptap/extension-color'
import Highlight from '@tiptap/extension-highlight'
import FontFamily from '@tiptap/extension-font-family'
import TextAlign from '@tiptap/extension-text-align'
import LinkExtension from '@tiptap/extension-link'
import Table from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import TableHeader from '@tiptap/extension-table-header'
import TableCell from '@tiptap/extension-table-cell'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCursor from '@tiptap/extension-collaboration-cursor'
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider'
import {
  absolutePositionToRelativePosition,
  relativePositionToAbsolutePosition,
  ySyncPluginKey,
  yUndoPluginKey,
} from 'y-prosemirror'
import * as Y from 'yjs'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowLeft, Check, ChevronDown, CloudOff, Download, FileText, LoaderCircle, MessageSquare, Share2, Users, WifiOff } from 'lucide-react'
import { api, ApiError, apiBlob, uploadImage } from '../../core/api'
import { useAuth } from '../../core/auth'
import { env } from '../../env'
import { keys, queryClient } from '../../core/query'
import { canEdit, canOwn, type CommentThread, type DocumentDetail, type Page } from '../../core/types'
import { useToast } from '../../core/toast'
import { Avatar, Badge, Button, ErrorState, IconButton, InteractiveButton, LoadingState, MenuItemButton, MenuPopover } from '../../components/ui'
import { useDismissibleLayer } from '../../hooks/useDismissibleLayer'
import { base64, cn, downloadBlob, fromBase64 } from '../../lib/utils'
import EditorToolbar from './EditorToolbar'
import {
  commentHighlightPluginKey,
  createCommentHighlightExtension,
  FontSize,
  ResizableImage,
  type CommentHighlightRange,
} from './editor-extensions'
import { InkSketch } from './InkSketchNode'
import { PlanTimeButton } from '../calendar/PlanTimeButton'
import { CommentsPanel, ShareDialog, VersionsPanel } from './EditorPanels'

type SaveState = 'Saving' | 'Saved' | 'Offline' | 'Error'
const userColors = ['#6d5ce8', '#0f9f82', '#dd6b20', '#d9467b', '#2684ff', '#8b5cf6', '#0891b2']

export default function DocumentEditorPage() {
  const { documentId = '' } = useParams()
  const navigate = useNavigate()
  const doc = useQuery({
    queryKey: keys.document(documentId),
    queryFn: () => api<{ document: DocumentDetail }>(`/documents/${documentId}`),
    enabled: Boolean(documentId),
    retry: false,
  })
  if (doc.isLoading) return <div className="grid h-full place-items-center"><LoadingState label="Opening document" /></div>
  if (doc.isError || !doc.data) {
    return (
      <ErrorState
        title="Document unavailable"
        description="It may have been deleted or your access may have changed."
        retry={() => navigate('/documents')}
      />
    )
  }
  if (doc.data.document.isDeleted) {
    return (
      <ErrorState
        title="This document is in Trash"
        description="Restore it from the document library before editing."
        retry={() => navigate('/documents?view=trash')}
      />
    )
  }
  return <EditorWorkspace key={documentId} document={doc.data.document} />
}

type CollabSession = {
  documentId: string
  ydoc: Y.Doc
  wsProvider: HocuspocusProviderWebsocket
  provider: HocuspocusProvider
}

function EditorWorkspace({ document }: { document: DocumentDetail }) {
  const [collab, setCollab] = useState<CollabSession | null>(null)

  useEffect(() => {
    const ydoc = new Y.Doc()
    const wsProvider = new HocuspocusProviderWebsocket({
      url: `${env.VITE_WS_URL}?documentId=${encodeURIComponent(document.id)}`,
      delay: 1000,
      factor: 2,
      maxDelay: 30_000,
      jitter: true,
    })
    const provider = new HocuspocusProvider({
      websocketProvider: wsProvider,
      name: `document:${document.id}`,
      document: ydoc,
    })
    provider.attach()
    setCollab({ documentId: document.id, ydoc, wsProvider, provider })
    return () => {
      provider.destroy()
      wsProvider.destroy()
      ydoc.destroy()
    }
  }, [document.id])

  if (!collab || collab.documentId !== document.id) {
    return <div className="grid h-full place-items-center"><LoadingState label="Connecting editor" /></div>
  }

  return <EditorSession key={document.id} document={document} collab={collab} />
}

function EditorSession({ document, collab }: { document: DocumentDetail; collab: CollabSession }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [searchParams] = useSearchParams()
  const editable = canEdit(document.effectivePermission, user)
  const { ydoc, wsProvider, provider } = collab

  const [tab, setTab] = useState<'home' | 'insert' | 'layout' | 'review'>('home')
  const [title, setTitle] = useState(document.title)
  const [pageSize, setPageSize] = useState(document.pageSize)
  const [saveState, setSaveState] = useState<SaveState>('Saving')
  const [selection, setSelection] = useState('')
  const [words, setWords] = useState(0)
  const [collaborators, setCollaborators] = useState<{ id: string; name: string; color: string; avatarUrl: string | null }[]>([])
  const [comments, setComments] = useState(() => Boolean(searchParams.get('thread')))
  const [activeThreadId, setActiveThreadId] = useState<string | null>(() => searchParams.get('thread'))
  const [versions, setVersions] = useState(false)
  const [share, setShare] = useState(false)
  const [exportMenu, setExportMenu] = useState(false)
  const [revokedError, setRevokedError] = useState<string | null>(null)
  const [orphanedThreadIds, setOrphanedThreadIds] = useState<Set<string>>(() => new Set())

  const revisionRef = useRef(document.contentRevision)
  const syncedTitleRef = useRef(document.title)
  const exportMenuRef = useDismissibleLayer(exportMenu, () => setExportMenu(false))
  const editableRef = useRef(editable)
  editableRef.current = editable
  const metadataPendingRef = useRef(false)
  const editorRef = useRef<ReturnType<typeof useEditor>>(null)
  const draftStorageKey = `northstar-offline-draft-${document.id}`

  useEffect(() => {
    revisionRef.current = document.contentRevision
    syncedTitleRef.current = document.title
    setTitle(document.title)
    setPageSize(document.pageSize)
  }, [document.contentRevision, document.title, document.pageSize])

  const identity = useMemo(
    () => ({
      id: user!.id,
      name: user!.displayName,
      color: userColors[Math.abs(hash(user!.id)) % userColors.length],
      avatarUrl: user!.avatarUrl,
    }),
    [user],
  )

  const metadata = useMutation({
    mutationFn: (body: { title?: string; pageSize?: 'a4' | 'letter' }) =>
      api<{ document: DocumentDetail }>(`/documents/${document.id}`, {
        method: 'PATCH',
        headers: { 'If-Match': `"${revisionRef.current}"` },
        body,
      }),
    onSuccess: ({ document: next }) => {
      revisionRef.current = next.contentRevision
      syncedTitleRef.current = next.title
      setTitle(next.title)
      setPageSize(next.pageSize)
      queryClient.setQueryData(keys.document(document.id), { document: next })
      void queryClient.invalidateQueries({ queryKey: ['documents'] })
      setSaveState(computeSaveState(provider, false))
    },
    onError: (error: Error) => {
      if (error instanceof ApiError && error.code === 'CONFLICT') {
        const current = error.details?.current as DocumentDetail | undefined
        if (current) {
          revisionRef.current = current.contentRevision
          syncedTitleRef.current = current.title
          setTitle(current.title)
          setPageSize(current.pageSize)
          queryClient.setQueryData(keys.document(document.id), { document: current })
        }
        toast.push({
          title: 'Document updated elsewhere',
          description: 'Refreshed the latest document details. Re-apply your metadata change if needed.',
          tone: 'error',
        })
        setSaveState(computeSaveState(provider, false))
        return
      }
      setSaveState('Error')
      toast.push({ title: 'Could not save document details', description: error.message, tone: 'error' })
    },
  })

  useEffect(() => {
    documentTitle(title)
  }, [title])

  const editor = useEditor({
    editable,
    extensions: [
      StarterKit.configure({ history: false }),
      Underline,
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      FontFamily,
      FontSize,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      LinkExtension.configure({ openOnClick: false, autolink: true }),
      ResizableImage,
      InkSketch,
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      Collaboration.configure({ document: ydoc }),
      CollaborationCursor.configure({ provider, user: identity }),
      createCommentHighlightExtension((threadId) => {
        setComments(true)
        setVersions(false)
        setActiveThreadId(threadId)
      }),
    ],
    editorProps: {
      attributes: {
        'aria-label': editable ? 'Document editor' : 'Read-only document',
        role: 'textbox',
        'aria-multiline': 'true',
        spellcheck: 'true',
      },
    },
    onCreate: ({ editor: created }) => setWords(countWords(created.getText())),
    onUpdate: ({ editor: updated }) => {
      setWords(countWords(updated.getText()))
      setSaveState(computeSaveState(provider, metadataPendingRef.current))
    },
    onSelectionUpdate: ({ editor: active }) => {
      const { from, to } = active.state.selection
      setSelection(from === to ? '' : active.state.doc.textBetween(from, to, ' ').slice(0, 500))
    },
  }, [provider, ydoc])

  metadataPendingRef.current = metadata.isPending
  editorRef.current = editor

  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.setEditable(editable)
  }, [editor, editable])

  useEffect(() => {
    provider.setAwarenessField('user', identity)
  }, [provider, identity])

  const openCommentThreads = useQuery({
    queryKey: keys.comments(document.id, 'open'),
    queryFn: () => api<Page<CommentThread>>(`/documents/${document.id}/comments?status=open&limit=100`),
  })

  const resolvedRanges = useMemo(() => {
    const ranges: CommentHighlightRange[] = []
    const orphaned = new Set<string>()
    const items = openCommentThreads.data?.items
    if (!editor || !Array.isArray(items) || items.length === 0) return { ranges, orphaned }

    const syncState = ySyncPluginKey.getState(editor.state)
    const mapping = syncState?.binding?.mapping
    const fragment = ydoc.getXmlFragment('default')
    if (!mapping) return { ranges, orphaned }

    for (const thread of items) {
      try {
        const startRel = Y.decodeRelativePosition(fromBase64(thread.anchor.startRelativePosition))
        const endRel = Y.decodeRelativePosition(fromBase64(thread.anchor.endRelativePosition))
        const from = relativePositionToAbsolutePosition(ydoc, fragment, startRel, mapping)
        const to = relativePositionToAbsolutePosition(ydoc, fragment, endRel, mapping)
        if (from === null || to === null || to <= from) {
          orphaned.add(thread.id)
        } else {
          ranges.push({ id: thread.id, from, to, active: thread.id === activeThreadId })
        }
      } catch {
        orphaned.add(thread.id)
      }
    }
    return { ranges, orphaned }
  }, [editor, openCommentThreads.data, ydoc, activeThreadId, words])

  useEffect(() => {
    setOrphanedThreadIds(resolvedRanges.orphaned)
    if (!editor || editor.isDestroyed) return
    editor.view.dispatch(editor.state.tr.setMeta(commentHighlightPluginKey, resolvedRanges.ranges))
  }, [editor, resolvedRanges])

  useEffect(() => {
    const awareness = provider.awareness
    const updateStatus = () => {
      setSaveState(computeSaveState(provider, metadataPendingRef.current))
      if (wsProvider.status === 'connected' && provider.synced && !provider.hasUnsyncedChanges) {
        try { localStorage.removeItem(draftStorageKey) } catch { /* ignore storage quota */ }
      }
    }

    const onSynced = ({ state }: { state: boolean }) => {
      if (state) {
        try {
          const cached = localStorage.getItem(draftStorageKey)
          if (cached && editableRef.current) {
            Y.applyUpdate(ydoc, fromBase64(cached), 'local-recovery')
            localStorage.removeItem(draftStorageKey)
            toast.push({ title: 'Recovered offline edits', description: 'Synced your local changes back to the document.' })
          }
        } catch { /* ignore malformed draft */ }
      }
      updateStatus()
    }

    const onClose = ({ event }: { event: { code?: number; reason?: string } }) => {
      const code = event?.code
      if (code === 4409) {
        const currentEditor = editorRef.current
        if (currentEditor && !currentEditor.isDestroyed) {
          yUndoPluginKey.getState(currentEditor.state)?.undoManager?.clear()
        }
        void queryClient.invalidateQueries({ queryKey: keys.document(document.id) })
        void queryClient.invalidateQueries({ queryKey: keys.versions(document.id) })
        void queryClient.invalidateQueries({ queryKey: ['document', document.id, 'comments'] })
        toast.push({ title: 'Version restored', description: 'Document resynchronized to the restored version.' })
        window.setTimeout(() => void provider.connect(), 80)
        return
      }
      if (code === 4400) {
        provider.disconnect()
        setRevokedError('This collaboration request was rejected as invalid.')
        setSaveState('Error')
        return
      }
      if (code === 4401) {
        provider.disconnect()
        void queryClient.invalidateQueries({ queryKey: keys.me })
        toast.push({ title: 'Session expired', description: 'Please sign in again to continue.', tone: 'error' })
        return
      }
      if (code === 4403) {
        provider.disconnect()
        setRevokedError('Your access to this document was revoked.')
        setSaveState('Error')
        void queryClient.invalidateQueries({ queryKey: keys.document(document.id) })
        toast.push({ title: 'Access revoked', description: 'You no longer have active collaboration access.', tone: 'error' })
        return
      }
      if (code === 4404) {
        provider.disconnect()
        setSaveState('Error')
        void queryClient.invalidateQueries({ queryKey: keys.document(document.id) })
        toast.push({ title: 'Document moved to trash', description: 'This document is no longer active.', tone: 'error' })
        navigate('/documents')
        return
      }
      updateStatus()
    }

    const onAwareness = () => {
      if (!awareness) return
      const seen = new Map<string, typeof identity>()
      awareness.getStates().forEach((state: unknown) => {
        const candidate = (state as { user?: typeof identity }).user
        if (candidate?.id && candidate.id !== user?.id) seen.set(candidate.id, candidate)
      })
      setCollaborators([...seen.values()])
    }

    const onDocUpdate = () => {
      if (wsProvider.status !== 'connected' && editableRef.current) {
        try {
          localStorage.setItem(draftStorageKey, base64(Y.encodeStateAsUpdate(ydoc)))
        } catch { /* ignore storage quota */ }
      }
    }

    provider.on('status', updateStatus)
    provider.on('synced', onSynced)
    provider.on('unsyncedChanges', updateStatus)
    provider.on('close', onClose)
    awareness?.on('change', onAwareness)
    ydoc.on('update', onDocUpdate)
    updateStatus()

    return () => {
      provider.off('status', updateStatus)
      provider.off('synced', onSynced)
      provider.off('unsyncedChanges', updateStatus)
      provider.off('close', onClose)
      awareness?.off('change', onAwareness)
      ydoc.off('update', onDocUpdate)
    }
  }, [provider, wsProvider, ydoc, user?.id, document.id, draftStorageKey, navigate, toast])

  const flush = useCallback(() => {
    const trimmed = title.trim()
    if (trimmed && trimmed !== syncedTitleRef.current && editable) {
      setSaveState('Saving')
      metadata.mutate({ title: trimmed })
    } else {
      if (provider.hasUnsyncedChanges && wsProvider.status === 'connected') provider.forceSync()
      setSaveState(computeSaveState(provider, metadata.isPending))
    }
  }, [title, editable, metadata, provider, wsProvider.status])

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        flush()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [flush])

  async function addImage(file: File, alt: string, width: number) {
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      throw new Error('Choose a JPEG, PNG, WebP, or GIF no larger than 10 MiB.')
    }
    const image = await uploadImage(file, { resourceType: 'document', resourceId: document.id })
    editor?.chain().focus().setImage({
      src: image.secure_url,
      secureUrl: image.secure_url,
      alt,
      width,
      height: image.height,
      publicId: image.public_id,
    } as Record<string, unknown> as { src: string; alt: string; width: number }).run()
    toast.push({ title: 'Image inserted' })
  }

  async function exportDocument(format: 'docx' | 'pdf') {
    setExportMenu(false)
    try {
      const { blob } = await apiBlob(`/documents/${document.id}/export?format=${format}`)
      downloadBlob(blob, `${sanitize(title)}.${format}`)
      toast.push({ title: `${format.toUpperCase()} export ready` })
    } catch (error) {
      toast.push({ title: 'Export failed', description: error instanceof Error ? error.message : 'Try again.', tone: 'error' })
    }
  }

  function createAnchor() {
    if (!editor || !selection) return null
    const { from, to } = editor.state.selection
    const syncState = ySyncPluginKey.getState(editor.state)
    const mapping = syncState?.binding?.mapping
    const fragment = ydoc.getXmlFragment('default')
    if (mapping) {
      const startRel = absolutePositionToRelativePosition(from, fragment, mapping)
      const endRel = absolutePositionToRelativePosition(to, fragment, mapping)
      if (startRel && endRel) {
        return {
          startRelativePosition: base64(Y.encodeRelativePosition(startRel)),
          endRelativePosition: base64(Y.encodeRelativePosition(endRel)),
          quote: selection,
        }
      }
    }
    return {
      startRelativePosition: base64(Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(fragment, Math.max(0, from - 1)))),
      endRelativePosition: base64(Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(fragment, Math.max(0, to - 1)))),
      quote: selection,
    }
  }

  function selectThread(threadId: string) {
    setActiveThreadId(threadId)
    const target = resolvedRanges.ranges.find((range) => range.id === threadId)
    if (target && editor && !editor.isDestroyed) {
      editor.chain().setTextSelection({ from: target.from, to: target.to }).scrollIntoView().run()
    }
  }

  function changePageSize(next: 'a4' | 'letter') {
    setPageSize(next)
    setSaveState('Saving')
    metadata.mutate({ pageSize: next })
  }

  function reconnectAfterRestore() {
    if (editor && !editor.isDestroyed) {
      yUndoPluginKey.getState(editor.state)?.undoManager?.clear()
    }
    provider.disconnect()
    window.setTimeout(() => void provider.connect(), 100)
  }

  if (revokedError) {
    return <ErrorState title="Collaboration closed" description={revokedError} retry={() => navigate('/documents')} />
  }

  return (
    <div className="flex h-full min-w-0 flex-col bg-canvas">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-panel px-3 no-print">
        <IconButton label="Back to documents" onClick={() => navigate('/documents')}>
          <ArrowLeft className="size-4" />
        </IconButton>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--tool-soft)] text-[var(--tool-ink)]" data-tool="documents"><FileText className="size-4" /></span>
        <input
          value={title}
          readOnly={!editable}
          maxLength={150}
          onChange={(e) => { setTitle(e.target.value); setSaveState('Saving') }}
          onBlur={flush}
          className="min-w-0 max-w-lg flex-1 truncate rounded-md bg-transparent px-2 py-1 text-sm font-semibold outline-none hover:bg-canvas focus:bg-canvas focus:ring-2 focus:ring-brand/20"
          aria-label="Document title"
        />
        <SaveIndicator state={saveState} />
        <div className="ml-auto flex items-center gap-1">
          {collaborators.length > 0 && (
            <div className="mr-2 flex -space-x-2">
              {collaborators.slice(0, 4).map((person) => <Avatar key={person.id} name={person.name} src={person.avatarUrl} />)}
              {collaborators.length > 4 && <Avatar name={`+${collaborators.length - 4} more`} />}
            </div>
          )}
          <Badge tone={editable ? 'success' : 'neutral'}>{editable ? 'Editing' : 'View only'}</Badge>
          <PlanTimeButton type="document" id={document.id} title={document.title} />
          {canOwn(document.effectivePermission) && (
            <Button variant="secondary" size="sm" onClick={() => setShare(true)}>
              <Share2 className="size-4" />
              Share
            </Button>
          )}
          <div ref={exportMenuRef} className="relative">
            <Button variant="secondary" size="sm" aria-expanded={exportMenu} aria-haspopup="menu" onClick={() => setExportMenu(!exportMenu)}>
              <Download className="size-4" />
              Export
              <ChevronDown className="size-3" />
            </Button>
            {exportMenu && (
              <MenuPopover label="Export format" className="absolute right-0 top-10 z-40 w-44">
                <MenuItemButton onClick={() => void exportDocument('docx')}>Word document (.docx)</MenuItemButton>
                <MenuItemButton onClick={() => void exportDocument('pdf')}>PDF document (.pdf)</MenuItemButton>
              </MenuPopover>
            )}
          </div>
        </div>
      </header>
      <EditorToolbar
        editor={editor}
        tab={tab}
        setTab={setTab}
        readOnly={!editable}
        pageSize={pageSize}
        onPageSize={changePageSize}
        onImage={addImage}
        onComments={() => { setComments(true); setVersions(false) }}
        onVersions={() => { setVersions(true); setComments(false) }}
      />
      <div className="relative flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-auto p-3 sm:p-5">
          <div
            className={cn(
              'editor-page editor-content mx-auto box-border w-full bg-white px-[clamp(2.5rem,9.5%,4.75rem)] py-[clamp(2.5rem,8.5%,4.5rem)] shadow-page',
              pageSize === 'a4' ? 'min-h-[1123px] max-w-[794px]' : 'min-h-[1056px] max-w-[816px]',
            )}
          >
            <EditorContent editor={editor} />
          </div>
        </div>
        <CommentsPanel
          documentId={document.id}
          open={comments}
          onClose={() => setComments(false)}
          selection={selection}
          createAnchor={createAnchor}
          orphanedThreadIds={orphanedThreadIds}
          activeThreadId={activeThreadId}
          onSelectThread={selectThread}
        />
        <VersionsPanel
          documentId={document.id}
          canRestore={editable}
          open={versions}
          onClose={() => setVersions(false)}
          onRestored={reconnectAfterRestore}
        />
      </div>
      <footer className="flex h-8 shrink-0 items-center justify-between border-t border-line bg-panel px-4 text-[11px] text-muted no-print">
        <div className="flex items-center gap-4">
          <span>{words.toLocaleString()} words</span>
          <span>{pageSize.toUpperCase()}</span>
          <SaveIndicator state={saveState} />
        </div>
        <div className="flex items-center gap-3">
          <InteractiveButton onClick={() => { setComments(true); setVersions(false) }} className="flex items-center gap-1 rounded px-1.5 py-0.5 hover:text-ink">
            <MessageSquare className="size-3.5" />
            Comments
          </InteractiveButton>
          <span className="flex items-center gap-1"><Users className="size-3.5" />{collaborators.length + 1} online</span>
        </div>
      </footer>
      <ShareDialog document={document} open={share} onClose={() => setShare(false)} />
    </div>
  )
}

function SaveIndicator({ state }: { state: SaveState }) {
  return (
    <span
      className={cn(
        'flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px]',
        state === 'Error' ? 'bg-red-500/10 text-danger' : state === 'Offline' ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300' : 'text-muted',
      )}
      aria-live="polite"
    >
      {state === 'Saving' ? <LoaderCircle className="size-3 animate-spin" /> : state === 'Saved' ? <Check className="size-3 text-emerald-600" /> : state === 'Offline' ? <WifiOff className="size-3" /> : <CloudOff className="size-3" />}
      {state}
    </span>
  )
}

function computeSaveState(provider: HocuspocusProvider, metadataPending: boolean): SaveState {
  if (metadataPending) return 'Saving'
  const status = provider.configuration.websocketProvider.status
  if (status === 'disconnected') return 'Offline'
  if (status === 'connecting' || !provider.synced || provider.hasUnsyncedChanges) return 'Saving'
  return 'Saved'
}

function countWords(text: string) { return text.trim() ? text.trim().split(/\s+/).length : 0 }
function hash(value: string) { let result = 0; for (let i = 0; i < value.length; i += 1) result = ((result << 5) - result) + value.charCodeAt(i); return result | 0 }
function sanitize(value: string) { return value.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 120) || 'document' }
function documentTitle(title: string) { window.document.title = `${title || 'Untitled document'} · Northstar` }
