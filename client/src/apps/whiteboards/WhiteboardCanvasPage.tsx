import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import Highlight from '@tiptap/extension-highlight'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCursor from '@tiptap/extension-collaboration-cursor'
import type { HocuspocusProvider } from '@hocuspocus/provider'
import * as Y from 'yjs'
import { Eraser, Trash2 } from 'lucide-react'
import { IconButton, Select } from '../../components/ui'
import { cn } from '../../lib/utils'
import { hitTestStroke, normalizeInkPoint, renderPaperBackground, renderStrokeOnContext } from './ink-render'
import type { InkPageMeta, InkStroke, InkTool, PaperTemplate } from './ink-types'

export function WhiteboardCanvasPage({
  page,
  pageNumber,
  totalPages,
  active,
  ydoc,
  provider,
  identity,
  editable,
  tool,
  color,
  strokeWidth,
  penOnly,
  darkPaper,
  zoom,
  onSelectPage,
  onTemplateChange,
  onTitleChange,
  onDeletePage,
}: {
  page: InkPageMeta
  pageNumber: number
  totalPages: number
  active: boolean
  ydoc: Y.Doc
  provider: HocuspocusProvider
  identity: { id: string; name: string; color: string; avatarUrl: string | null }
  editable: boolean
  tool: InkTool
  color: string
  strokeWidth: number
  penOnly: boolean
  darkPaper: boolean
  zoom: 'fit' | number
  onSelectPage: () => void
  onTemplateChange: (template: PaperTemplate) => void
  onTitleChange: (title: string) => void
  onDeletePage: () => void
}) {
  const yStrokes = useMemo(() => ydoc.getArray<InkStroke>(`inkStrokes:${page.id}`), [ydoc, page.id])
  const [strokes, setStrokes] = useState<InkStroke[]>(() => yStrokes.toArray())
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const draftStrokeRef = useRef<InkStroke | null>(null)
  const drawingRef = useRef(false)

  useEffect(() => {
    const syncStrokes = () => setStrokes(yStrokes.toArray())
    syncStrokes()
    yStrokes.observe(syncStrokes)
    return () => yStrokes.unobserve(syncStrokes)
  }, [yStrokes])

  const redraw = useCallback((preview?: InkStroke | null) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    renderPaperBackground(ctx, page.template, page.width, page.height, darkPaper)
    for (const stroke of strokes) renderStrokeOnContext(ctx, stroke)
    if (preview) renderStrokeOnContext(ctx, preview)
  }, [page.template, page.width, page.height, darkPaper, strokes])

  useEffect(() => { redraw() }, [redraw])

  const textEditor = useEditor({
    editable: editable && tool === 'text',
    extensions: [
      StarterKit.configure({ history: false }),
      Underline,
      Highlight.configure({ multicolor: true }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Collaboration.configure({ document: ydoc, field: `pageText:${page.id}` }),
      CollaborationCursor.configure({ provider, user: identity }),
    ],
    editorProps: {
      attributes: {
        'aria-label': `${page.title} typed notes`,
        class: cn('min-h-14 outline-none text-sm leading-6', darkPaper ? 'text-slate-100' : 'text-slate-900'),
      },
    },
  }, [ydoc, provider, page.id])

  useEffect(() => {
    if (textEditor && !textEditor.isDestroyed) {
      textEditor.setEditable(editable && tool === 'text')
    }
  }, [textEditor, editable, tool])

  function shouldIgnorePointer(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!editable || tool === 'text') return true
    if (penOnly && event.pointerType === 'touch') return true
    return false
  }

  function removeIntersectingStrokes(x: number, y: number) {
    const snapshot = yStrokes.toArray()
    const indicesToRemove: number[] = []
    snapshot.forEach((stroke, index) => {
      if (hitTestStroke(stroke, x, y, 16)) indicesToRemove.push(index)
    })
    if (indicesToRemove.length) {
      ydoc.transact(() => {
        for (let i = indicesToRemove.length - 1; i >= 0; i -= 1) {
          yStrokes.delete(indicesToRemove[i]!, 1)
        }
      }, 'ink-erase')
    }
  }

  function handlePointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    onSelectPage()
    if (shouldIgnorePointer(event)) return
    const canvas = canvasRef.current
    if (!canvas) return
    event.preventDefault()
    canvas.setPointerCapture(event.pointerId)
    const rect = canvas.getBoundingClientRect()
    const pt = normalizeInkPoint(event.clientX, event.clientY, rect, page.width, page.height, event.pressure)

    drawingRef.current = true
    if (tool === 'eraser') {
      removeIntersectingStrokes(pt[0], pt[1])
      return
    }
    draftStrokeRef.current = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      tool: tool === 'highlighter' ? 'highlighter' : 'pen',
      color,
      width: strokeWidth,
      points: [pt],
    }
    redraw(draftStrokeRef.current)
  }

  function handlePointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current || shouldIgnorePointer(event)) return
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const native = event.nativeEvent as PointerEvent & { getCoalescedEvents?: () => PointerEvent[] }
    const coalesced = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : []
    const samples = coalesced.length ? coalesced : [event.nativeEvent]

    if (tool === 'eraser') {
      for (const sample of samples) {
        const pt = normalizeInkPoint(sample.clientX, sample.clientY, rect, page.width, page.height, sample.pressure)
        removeIntersectingStrokes(pt[0], pt[1])
      }
      return
    }
    if (!draftStrokeRef.current) return
    const nextPoints = [...draftStrokeRef.current.points]
    for (const sample of samples) {
      nextPoints.push(normalizeInkPoint(sample.clientX, sample.clientY, rect, page.width, page.height, sample.pressure))
    }
    draftStrokeRef.current = { ...draftStrokeRef.current, points: nextPoints }
    redraw(draftStrokeRef.current)
  }

  function handlePointerUp(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return
    drawingRef.current = false
    const canvas = canvasRef.current
    if (canvas?.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
    if (draftStrokeRef.current) {
      const committed = draftStrokeRef.current
      draftStrokeRef.current = null
      ydoc.transact(() => {
        yStrokes.push([committed])
      }, 'ink-draw')
    }
  }

  function clearInk() {
    if (!editable || !yStrokes.length) return
    ydoc.transact(() => {
      yStrokes.delete(0, yStrokes.length)
    }, 'ink-clear')
  }

  const canvasWidth = zoom === 'fit'
    ? 'min(100%, 1200px)'
    : `min(100%, ${Math.round(page.width * zoom)}px)`

  return (
    <section
      aria-label={`${page.title} canvas`}
      onMouseDown={onSelectPage}
      style={{ width: canvasWidth }}
      className={cn(
        'mx-auto overflow-hidden rounded-2xl border bg-panel shadow-page transition-shadow',
        active ? 'border-brand/50 ring-2 ring-brand/15' : 'border-line',
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-panel px-4 py-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-canvas px-2 py-0.5 font-semibold tabular-nums text-muted">
            Page {pageNumber} / {totalPages}
          </span>
          <input
            aria-label={`Title for page ${pageNumber}`}
            value={page.title}
            readOnly={!editable}
            maxLength={60}
            onChange={(e) => onTitleChange(e.target.value)}
            className="w-44 truncate rounded bg-transparent px-1.5 py-0.5 font-semibold text-ink outline-none hover:bg-canvas focus:bg-canvas focus:ring-2 focus:ring-brand/20"
          />
          <span className="text-muted">· {strokes.length} stroke{strokes.length === 1 ? '' : 's'}</span>
        </div>
        {editable && (
          <div className="flex items-center gap-1.5">
            <Select
              aria-label={`Paper template for page ${pageNumber}`}
              value={page.template}
              onChange={(e) => onTemplateChange(e.target.value as PaperTemplate)}
              className="h-7 w-24 text-xs"
            >
              <option value="blank">Blank</option>
              <option value="lined">Ruled</option>
              <option value="grid">Grid</option>
              <option value="dotted">Dotted</option>
            </Select>
            <IconButton label={`Clear ink on page ${pageNumber}`} size="icon-sm" disabled={!strokes.length} onClick={clearInk}>
              <Eraser className="size-3.5" />
            </IconButton>
            {totalPages > 1 && (
              <IconButton label={`Delete page ${pageNumber}`} size="icon-sm" onClick={onDeletePage}>
                <Trash2 className="size-3.5 text-danger" />
              </IconButton>
            )}
          </div>
        )}
      </header>

      <div className={cn('relative w-full', darkPaper ? 'bg-[#131926]' : 'bg-white')}>
        <canvas
          ref={canvasRef}
          width={page.width}
          height={page.height}
          aria-label={`Ink writing surface page ${pageNumber}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={cn(
            'block w-full select-none',
            !editable || tool === 'text' ? 'cursor-default' : tool === 'eraser' ? 'cursor-cell' : 'cursor-crosshair',
          )}
          style={{ touchAction: tool === 'text' ? 'auto' : 'none', aspectRatio: `${page.width} / ${page.height}` }}
        />

        <div
          className={cn(
            'absolute inset-x-6 top-5 rounded-xl px-4 py-3 transition-colors',
            tool === 'text'
              ? (darkPaper ? 'bg-slate-900/70 ring-2 ring-brand/40' : 'bg-white/85 ring-2 ring-brand/40')
              : 'pointer-events-none bg-transparent',
          )}
        >
          {textEditor && (
            <div className="note-editor">
              <EditorContent editor={textEditor} />
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
