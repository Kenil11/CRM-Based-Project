import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider'
import * as Y from 'yjs'
import {
  ArrowLeft, Check, ChevronDown, CloudOff, Copy, Download, Eraser, Highlighter, History,
  LoaderCircle, Moon, PenTool, Plus, Redo2, Share2, Sun, TabletSmartphone, Type, Undo2, Users, WifiOff,
} from 'lucide-react'
import { api, ApiError, apiBlob } from '../../core/api'
import { useAuth } from '../../core/auth'
import { env } from '../../env'
import { keys, queryClient } from '../../core/query'
import { canEdit, canOwn, type DocumentDetail } from '../../core/types'
import { useToast } from '../../core/toast'
import {
  Avatar, Badge, Button, ErrorState, IconButton, InteractiveButton, LoadingState, MenuItemButton, MenuPopover, Select,
} from '../../components/ui'
import { useDismissibleLayer } from '../../hooks/useDismissibleLayer'
import { base64, cn, downloadBlob, fromBase64 } from '../../lib/utils'
import { PlanTimeButton } from '../calendar/PlanTimeButton'
import { ShareDialog, VersionsPanel } from '../documents/EditorPanels'
import { exportInkPageToPngBlob } from './ink-render'
import { inkColorSwatches, inkStrokeWidths, type InkPageMeta, type InkStroke, type InkTool, type PaperTemplate } from './ink-types'
import { WhiteboardCanvasPage } from './WhiteboardCanvasPage'

type SaveState = 'Saving' | 'Saved' | 'Offline' | 'Error'
const userColors = ['#6d5ce8', '#0f9f82', '#dd6b20', '#d9467b', '#2684ff', '#8b5cf6', '#0891b2']

export default function WhiteboardEditorPage() {
  const { boardId = '' } = useParams()
  const navigate = useNavigate()
  const doc = useQuery({
    queryKey: keys.whiteboard(boardId),
    queryFn: () => api<{ document: DocumentDetail }>(`/whiteboards/${boardId}`),
    enabled: Boolean(boardId),
    retry: false,
  })
  if (doc.isLoading) return <div className="grid h-full place-items-center"><LoadingState label="Opening whiteboard" /></div>
  if (doc.isError || !doc.data) {
    return (
      <ErrorState
        title="Whiteboard unavailable"
        description="It may have been deleted or your access may have changed."
        retry={() => navigate('/whiteboards')}
      />
    )
  }
  if (doc.data.document.isDeleted) {
    return (
      <ErrorState
        title="This whiteboard is in Trash"
        description="Restore it from Whiteboards before editing."
        retry={() => navigate('/whiteboards?view=trash')}
      />
    )
  }
  return <WhiteboardCollabRoot key={boardId} document={doc.data.document} />
}

type CollabSession = {
  documentId: string
  ydoc: Y.Doc
  wsProvider: HocuspocusProviderWebsocket
  provider: HocuspocusProvider
}

function WhiteboardCollabRoot({ document }: { document: DocumentDetail }) {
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
    return <div className="grid h-full place-items-center"><LoadingState label="Connecting ink canvas" /></div>
  }

  return <WhiteboardWorkspace key={document.id} document={document} collab={collab} />
}

function WhiteboardWorkspace({ document, collab }: { document: DocumentDetail; collab: CollabSession }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const editable = canEdit(document.effectivePermission, user)
  const { ydoc, wsProvider, provider } = collab

  const [title, setTitle] = useState(document.title)
  const [saveState, setSaveState] = useState<SaveState>('Saving')
  const [collaborators, setCollaborators] = useState<{ id: string; name: string; color: string; avatarUrl: string | null }[]>([])
  const [pages, setPages] = useState<InkPageMeta[]>([])
  const [activePageId, setActivePageId] = useState('page-1')
  const [tool, setTool] = useState<InkTool>('pen')
  const [color, setColor] = useState<string>('#172033')
  const [strokeWidth, setStrokeWidth] = useState<number>(4)
  const [penOnly, setPenOnly] = useState(false)
  const [darkPaper, setDarkPaper] = useState(false)
  const [zoom, setZoom] = useState<'fit' | number>('fit')
  const [versionsOpen, setVersionsOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [revokedError, setRevokedError] = useState<string | null>(null)
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)

  const revisionRef = useRef(document.contentRevision)
  const syncedTitleRef = useRef(document.title)
  const editableRef = useRef(editable)
  editableRef.current = editable
  const metadataPendingRef = useRef(false)
  const exportMenuRef = useDismissibleLayer(exportOpen, () => setExportOpen(false))
  const undoManagerRef = useRef<Y.UndoManager | null>(null)
  const draftStorageKey = `northstar-whiteboard-draft-${document.id}`

  useEffect(() => {
    revisionRef.current = document.contentRevision
    syncedTitleRef.current = document.title
    setTitle(document.title)
  }, [document.contentRevision, document.title])

  useEffect(() => {
    window.document.title = `${title || 'Untitled whiteboard'} · Northstar`
  }, [title])

  const identity = useMemo(
    () => ({
      id: user!.id,
      name: user!.displayName,
      color: userColors[Math.abs(hash(user!.id)) % userColors.length],
      avatarUrl: user!.avatarUrl,
    }),
    [user],
  )

  useEffect(() => {
    provider.setAwarenessField('user', identity)
  }, [provider, identity])

  const metadata = useMutation({
    mutationFn: (body: { title?: string }) =>
      api<{ document: DocumentDetail }>(`/whiteboards/${document.id}`, {
        method: 'PATCH',
        headers: { 'If-Match': `"${revisionRef.current}"` },
        body,
      }),
    onSuccess: ({ document: next }) => {
      revisionRef.current = next.contentRevision
      syncedTitleRef.current = next.title
      setTitle(next.title)
      queryClient.setQueryData(keys.whiteboard(document.id), { document: next })
      void queryClient.invalidateQueries({ queryKey: ['whiteboards'] })
      setSaveState(computeSaveState(provider, false))
    },
    onError: (error: Error) => {
      if (error instanceof ApiError && error.code === 'CONFLICT') {
        const current = error.details?.current as DocumentDetail | undefined
        if (current) {
          revisionRef.current = current.contentRevision
          syncedTitleRef.current = current.title
          setTitle(current.title)
          queryClient.setQueryData(keys.whiteboard(document.id), { document: current })
        }
        toast.push({ title: 'Whiteboard updated elsewhere', description: 'Refreshed latest metadata.', tone: 'error' })
        setSaveState(computeSaveState(provider, false))
        return
      }
      setSaveState('Error')
      toast.push({ title: 'Could not rename whiteboard', description: error.message, tone: 'error' })
    },
  })
  metadataPendingRef.current = metadata.isPending

  // Sync Yjs pages array + page metadata
  useEffect(() => {
    const pageOrder = ydoc.getArray<string>('inkPageOrder')
    const pageMeta = ydoc.getMap<InkPageMeta>('inkPageMeta')

    const syncPages = () => {
      const order = pageOrder.toArray()
      if (!order.length && provider.synced && editableRef.current) {
        ydoc.transact(() => {
          pageOrder.push(['page-1'])
          pageMeta.set('page-1', { id: 'page-1', title: 'Page 1', template: 'lined', width: 960, height: 1240 })
        })
        return
      }
      const resolved = order.map((id, idx) => {
        const meta = pageMeta.get(id)
        return meta ?? { id, title: `Page ${idx + 1}`, template: 'lined' as PaperTemplate, width: 960, height: 1240 }
      })
      setPages(resolved)
      setActivePageId((current) => (resolved.some((p) => p.id === current) ? current : (resolved[0]?.id ?? 'page-1')))
    }

    syncPages()
    pageOrder.observe(syncPages)
    pageMeta.observe(syncPages)
    provider.on('synced', syncPages)
    return () => {
      pageOrder.unobserve(syncPages)
      pageMeta.unobserve(syncPages)
      provider.off('synced', syncPages)
    }
  }, [ydoc, provider])

  // Ink UndoManager tracking current active page's stroke Y.Array + page order
  useEffect(() => {
    const strokeArr = ydoc.getArray<InkStroke>(`inkStrokes:${activePageId}`)
    const manager = new Y.UndoManager(strokeArr, { trackedOrigins: new Set(['ink-draw', 'ink-erase', 'ink-clear']) })
    undoManagerRef.current = manager
    const updateFlags = () => {
      setCanUndo(manager.canUndo())
      setCanRedo(manager.canRedo())
    }
    updateFlags()
    manager.on('stack-item-added', updateFlags)
    manager.on('stack-item-popped', updateFlags)
    return () => {
      manager.destroy()
      undoManagerRef.current = null
    }
  }, [ydoc, activePageId])

  // Hocuspocus sync status, presence, draft recovery, and close codes
  useEffect(() => {
    const awareness = provider.awareness
    const updateStatus = () => {
      setSaveState(computeSaveState(provider, metadataPendingRef.current))
      if (wsProvider.status === 'connected' && provider.synced && !provider.hasUnsyncedChanges) {
        try { localStorage.removeItem(draftStorageKey) } catch { /* ignore */ }
      }
    }

    const onSynced = ({ state }: { state: boolean }) => {
      if (state) {
        try {
          const cached = localStorage.getItem(draftStorageKey)
          if (cached && editableRef.current) {
            Y.applyUpdate(ydoc, fromBase64(cached), 'local-recovery')
            localStorage.removeItem(draftStorageKey)
            toast.push({ title: 'Recovered offline ink edits' })
          }
        } catch { /* ignore */ }
      }
      updateStatus()
    }

    const onClose = ({ event }: { event: { code?: number } }) => {
      const code = event?.code
      if (code === 4409) {
        void queryClient.invalidateQueries({ queryKey: keys.whiteboard(document.id) })
        void queryClient.invalidateQueries({ queryKey: keys.versions(document.id) })
        toast.push({ title: 'Version restored', description: 'Reloading restored canvas.' })
        window.setTimeout(() => void provider.connect(), 80)
        return
      }
      if (code === 4401) {
        provider.disconnect()
        void queryClient.invalidateQueries({ queryKey: keys.me })
        toast.push({ title: 'Session expired', tone: 'error' })
        return
      }
      if (code === 4403) {
        provider.disconnect()
        setRevokedError('Your access to this whiteboard was revoked.')
        setSaveState('Error')
        return
      }
      if (code === 4404) {
        provider.disconnect()
        navigate('/whiteboards')
        toast.push({ title: 'Whiteboard moved to trash', tone: 'error' })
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
        try { localStorage.setItem(draftStorageKey, base64(Y.encodeStateAsUpdate(ydoc))) } catch { /* ignore */ }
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

  const flushTitle = useCallback(() => {
    const trimmed = title.trim()
    if (trimmed && trimmed !== syncedTitleRef.current && editable) {
      setSaveState('Saving')
      metadata.mutate({ title: trimmed })
    }
  }, [title, editable, metadata])

  function addPage(template: PaperTemplate = pages.at(-1)?.template ?? 'lined') {
    if (!editable) return
    const pageOrder = ydoc.getArray<string>('inkPageOrder')
    const pageMeta = ydoc.getMap<InkPageMeta>('inkPageMeta')
    const nextNum = pageOrder.length + 1
    const pageId = `page-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    ydoc.transact(() => {
      pageOrder.push([pageId])
      pageMeta.set(pageId, { id: pageId, title: `Page ${nextNum}`, template, width: 960, height: 1240 })
      ydoc.getArray(`inkStrokes:${pageId}`)
    })
    setActivePageId(pageId)
    toast.push({ title: `Added Page ${nextNum}` })
  }

  function duplicateActivePage() {
    if (!editable || !activePageId) return
    const currentMeta = pages.find((p) => p.id === activePageId)
    if (!currentMeta) return
    const pageOrder = ydoc.getArray<string>('inkPageOrder')
    const pageMeta = ydoc.getMap<InkPageMeta>('inkPageMeta')
    const sourceStrokes = ydoc.getArray<InkStroke>(`inkStrokes:${activePageId}`).toArray()
    const newId = `page-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const idx = pageOrder.toArray().indexOf(activePageId)
    ydoc.transact(() => {
      pageOrder.insert(idx + 1, [newId])
      pageMeta.set(newId, { ...currentMeta, id: newId, title: `${currentMeta.title} (Copy)`.slice(0, 60) })
      if (sourceStrokes.length) {
        ydoc.getArray<InkStroke>(`inkStrokes:${newId}`).push(sourceStrokes)
      }
    })
    setActivePageId(newId)
    toast.push({ title: 'Page duplicated' })
  }

  function updatePageMeta(pageId: string, patch: Partial<InkPageMeta>) {
    if (!editable) return
    const pageMeta = ydoc.getMap<InkPageMeta>('inkPageMeta')
    const curr = pageMeta.get(pageId)
    if (!curr) return
    pageMeta.set(pageId, { ...curr, ...patch })
  }

  function deletePage(pageId: string) {
    if (!editable) return
    const pageOrder = ydoc.getArray<string>('inkPageOrder')
    if (pageOrder.length <= 1) return
    const idx = pageOrder.toArray().indexOf(pageId)
    if (idx === -1) return
    const pageMeta = ydoc.getMap<InkPageMeta>('inkPageMeta')
    ydoc.transact(() => {
      pageOrder.delete(idx, 1)
      pageMeta.delete(pageId)
    })
    toast.push({ title: 'Page removed' })
  }

  async function handleExportPdf() {
    setExportOpen(false)
    try {
      const { blob } = await apiBlob(`/whiteboards/${document.id}/export?format=pdf`)
      downloadBlob(blob, `${sanitize(title)}.pdf`)
      toast.push({ title: 'Vector PDF export ready' })
    } catch (error) {
      toast.push({ title: 'Export failed', description: error instanceof Error ? error.message : 'Try again.', tone: 'error' })
    }
  }

  async function handleExportPng() {
    setExportOpen(false)
    const target = pages.find((p) => p.id === activePageId) ?? pages[0]
    if (!target) return
    try {
      const strokes = ydoc.getArray<InkStroke>(`inkStrokes:${target.id}`).toArray()
      const blob = await exportInkPageToPngBlob(target, strokes, darkPaper)
      downloadBlob(blob, `${sanitize(title)}-${sanitize(target.title)}.png`)
      toast.push({ title: 'PNG page exported' })
    } catch (error) {
      toast.push({ title: 'PNG export failed', description: error instanceof Error ? error.message : 'Try again.', tone: 'error' })
    }
  }

  if (revokedError) {
    return <ErrorState title="Whiteboard closed" description={revokedError} retry={() => navigate('/whiteboards')} />
  }

  return (
    <div className="flex h-full min-w-0 flex-col bg-canvas">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-panel px-3 no-print">
        <IconButton label="Back to whiteboards" onClick={() => navigate('/whiteboards')}>
          <ArrowLeft className="size-4" />
        </IconButton>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--tool-soft)] text-[var(--tool-ink)]" data-tool="whiteboards">
          <PenTool className="size-4" />
        </span>
        <input
          value={title}
          readOnly={!editable}
          maxLength={150}
          onChange={(e) => { setTitle(e.target.value); setSaveState('Saving') }}
          onBlur={flushTitle}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
          className="min-w-0 max-w-lg flex-1 truncate rounded-md bg-transparent px-2 py-1 text-sm font-semibold outline-none hover:bg-canvas focus:bg-canvas focus:ring-2 focus:ring-brand/20"
          aria-label="Whiteboard title"
        />
        <span
          className={cn(
            'flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px]',
            saveState === 'Error' ? 'bg-red-500/10 text-danger' : saveState === 'Offline' ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300' : 'text-muted',
          )}
          aria-live="polite"
        >
          {saveState === 'Saving' ? <LoaderCircle className="size-3 animate-spin" /> : saveState === 'Saved' ? <Check className="size-3 text-emerald-600" /> : saveState === 'Offline' ? <WifiOff className="size-3" /> : <CloudOff className="size-3" />}
          {saveState}
        </span>

        <div className="ml-auto flex items-center gap-1.5">
          {collaborators.length > 0 && (
            <div className="mr-1 flex -space-x-2">
              {collaborators.slice(0, 4).map((person) => <Avatar key={person.id} name={person.name} src={person.avatarUrl} />)}
            </div>
          )}
          <Badge tone={editable ? 'success' : 'neutral'}>{editable ? 'Editing' : 'View only'}</Badge>
          <PlanTimeButton type="whiteboard" id={document.id} title={document.title} />
          {canOwn(document.effectivePermission) && (
            <Button variant="secondary" size="sm" onClick={() => setShareOpen(true)}>
              <Share2 className="size-4" />
              Share
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => setVersionsOpen(!versionsOpen)}>
            <History className="size-4" />
            Versions
          </Button>
          <div ref={exportMenuRef} className="relative">
            <Button variant="secondary" size="sm" aria-expanded={exportOpen} aria-haspopup="menu" onClick={() => setExportOpen(!exportOpen)}>
              <Download className="size-4" />
              Export
              <ChevronDown className="size-3" />
            </Button>
            {exportOpen && (
              <MenuPopover label="Export whiteboard" className="absolute right-0 top-10 z-40 w-48">
                <MenuItemButton onClick={() => void handleExportPdf()}>Vector PDF (.pdf)</MenuItemButton>
                <MenuItemButton onClick={() => void handleExportPng()}>Current page (.png)</MenuItemButton>
              </MenuPopover>
            )}
          </div>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-4 py-2 no-print" role="toolbar" aria-label="Whiteboard ink tools">
        <div className="flex items-center gap-1 border-r border-line pr-2">
          <IconButton label="Pen tool" size="icon-sm" variant={tool === 'pen' ? 'primary' : 'ghost'} aria-pressed={tool === 'pen'} disabled={!editable} onClick={() => setTool('pen')}><PenTool className="size-4" /></IconButton>
          <IconButton label="Highlighter tool" size="icon-sm" variant={tool === 'highlighter' ? 'primary' : 'ghost'} aria-pressed={tool === 'highlighter'} disabled={!editable} onClick={() => setTool('highlighter')}><Highlighter className="size-4" /></IconButton>
          <IconButton label="Stroke eraser" size="icon-sm" variant={tool === 'eraser' ? 'primary' : 'ghost'} aria-pressed={tool === 'eraser'} disabled={!editable} onClick={() => setTool('eraser')}><Eraser className="size-4" /></IconButton>
          <IconButton label="Type rich text note" size="icon-sm" variant={tool === 'text' ? 'primary' : 'ghost'} aria-pressed={tool === 'text'} disabled={!editable} onClick={() => setTool('text')}><Type className="size-4" /></IconButton>
        </div>

        <div className="flex items-center gap-1.5 border-r border-line pr-2" role="group" aria-label="Ink colors">
          {inkColorSwatches.map((swatch) => (
            <InteractiveButton
              key={swatch.value}
              hoverScale={1.15}
              tapScale={0.9}
              aria-label={swatch.label}
              aria-pressed={color === swatch.value}
              disabled={!editable}
              onClick={() => { setColor(swatch.value); if (tool === 'eraser' || tool === 'text') setTool('pen') }}
              className={cn(
                'size-5 rounded-full border',
                color === swatch.value ? 'border-brand ring-2 ring-brand/40' : 'border-line',
              )}
              style={{ background: swatch.value }}
            />
          ))}
        </div>

        <div className="flex items-center gap-1 border-r border-line pr-2" role="group" aria-label="Stroke width">
          {inkStrokeWidths.map((w) => (
            <InteractiveButton
              key={w}
              aria-label={`Stroke width ${w}px`}
              aria-pressed={strokeWidth === w}
              disabled={!editable}
              onClick={() => setStrokeWidth(w)}
              className={cn('grid size-7 place-items-center rounded-md hover:bg-canvas', strokeWidth === w && 'bg-brand-soft text-brand ring-1 ring-brand/30')}
            >
              <span className="rounded-full bg-current" style={{ width: Math.min(14, w + 2), height: Math.min(14, w + 2) }} />
            </InteractiveButton>
          ))}
        </div>

        <div className="flex items-center gap-1 border-r border-line pr-2">
          <IconButton label="Undo ink stroke" size="icon-sm" disabled={!editable || !canUndo} onClick={() => undoManagerRef.current?.undo()}><Undo2 className="size-4" /></IconButton>
          <IconButton label="Redo ink stroke" size="icon-sm" disabled={!editable || !canRedo} onClick={() => undoManagerRef.current?.redo()}><Redo2 className="size-4" /></IconButton>
        </div>

        <Button
          size="xs"
          variant={penOnly ? 'primary' : 'secondary'}
          aria-pressed={penOnly}
          disabled={!editable}
          onClick={() => setPenOnly(!penOnly)}
          title="Ignore finger touch while drawing with stylus"
        >
          <TabletSmartphone className="size-3.5" />
          Pen only
        </Button>

        <IconButton
          label={darkPaper ? 'Switch to light paper' : 'Switch to dark inkboard'}
          size="icon-sm"
          onClick={() => {
            const next = !darkPaper
            setDarkPaper(next)
            if (next && color === '#172033') setColor('#f8fafc')
            if (!next && color === '#f8fafc') setColor('#172033')
          }}
        >
          {darkPaper ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </IconButton>

        <Select
          aria-label="Canvas zoom"
          value={String(zoom)}
          onChange={(e) => setZoom(e.target.value === 'fit' ? 'fit' : Number(e.target.value))}
          className="h-7 w-24 text-xs"
        >
          <option value="fit">Fit width</option>
          <option value="0.75">75%</option>
          <option value="1">100%</option>
          <option value="1.25">125%</option>
        </Select>

        {editable && (
          <div className="ml-auto flex items-center gap-1.5">
            <Button size="sm" variant="secondary" onClick={duplicateActivePage}>
              <Copy className="size-3.5" />
              Duplicate page
            </Button>
            <Button size="sm" onClick={() => addPage()}>
              <Plus className="size-4" />
              Add page
            </Button>
          </div>
        )}
      </div>

      <div className="relative flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 space-y-4 overflow-auto p-3 sm:p-4">
          {pages.map((page, index) => (
            <WhiteboardCanvasPage
              key={page.id}
              page={page}
              pageNumber={index + 1}
              totalPages={pages.length}
              active={page.id === activePageId}
              ydoc={ydoc}
              provider={provider}
              identity={identity}
              editable={editable}
              tool={tool}
              color={color}
              strokeWidth={strokeWidth}
              penOnly={penOnly}
              darkPaper={darkPaper}
              zoom={zoom}
              onSelectPage={() => setActivePageId(page.id)}
              onTemplateChange={(template) => updatePageMeta(page.id, { template })}
              onTitleChange={(nextTitle) => updatePageMeta(page.id, { title: nextTitle || `Page ${index + 1}` })}
              onDeletePage={() => deletePage(page.id)}
            />
          ))}

          {editable && (
            <div className="flex justify-center pb-6">
              <Button variant="secondary" onClick={() => addPage()}>
                <Plus className="size-4" />
                Add new page
              </Button>
            </div>
          )}
        </div>

        <VersionsPanel
          documentId={document.id}
          canRestore={editable}
          open={versionsOpen}
          onClose={() => setVersionsOpen(false)}
          onRestored={() => {
            provider.disconnect()
            window.setTimeout(() => void provider.connect(), 100)
          }}
        />
      </div>

      <footer className="flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line bg-panel px-4 py-1 text-[11px] text-muted no-print">
        <div className="flex items-center gap-2 overflow-x-auto">
          {pages.map((page, index) => (
            <InteractiveButton
              key={page.id}
              onClick={() => setActivePageId(page.id)}
              className={cn(
                'rounded-md px-2 py-0.5 text-xs font-medium transition-colors',
                page.id === activePageId ? 'bg-brand-soft text-brand' : 'hover:bg-canvas hover:text-ink',
              )}
            >
              {index + 1}. {page.title}
            </InteractiveButton>
          ))}
        </div>
        <span className="flex items-center gap-1"><Users className="size-3.5" />{collaborators.length + 1} online</span>
      </footer>

      <ShareDialog document={document} open={shareOpen} onClose={() => setShareOpen(false)} />
    </div>
  )
}

function computeSaveState(provider: HocuspocusProvider, metadataPending: boolean): SaveState {
  if (metadataPending) return 'Saving'
  const status = provider.configuration.websocketProvider.status
  if (status === 'disconnected') return 'Offline'
  if (status === 'connecting' || !provider.synced || provider.hasUnsyncedChanges) return 'Saving'
  return 'Saved'
}

function hash(value: string) {
  let result = 0
  for (let i = 0; i < value.length; i += 1) result = ((result << 5) - result) + value.charCodeAt(i)
  return result | 0
}

function sanitize(value: string) {
  return value.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 120) || 'whiteboard'
}
