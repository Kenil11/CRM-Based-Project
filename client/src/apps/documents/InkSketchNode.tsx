import { useCallback, useEffect, useRef, useState } from 'react'
import { Node, mergeAttributes } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { Eraser, Highlighter, PenTool, RotateCcw, Trash2 } from 'lucide-react'
import { IconButton, InteractiveButton } from '../../components/ui'
import { cn } from '../../lib/utils'
import { hitTestStroke, normalizeInkPoint, renderPaperBackground, renderStrokeOnContext } from '../whiteboards/ink-render'
import { inkColorSwatches, type InkPoint, type InkStroke } from '../whiteboards/ink-types'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    inkSketch: {
      insertInkSketch: () => ReturnType
    }
  }
}

export const InkSketch = Node.create({
  name: 'inkSketch',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      strokes: { default: [] },
      width: { default: 720 },
      height: { default: 280 },
      template: { default: 'grid' },
    }
  },
  parseHTML() {
    return [{ tag: 'div[data-ink-sketch]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-ink-sketch': 'true' })]
  },
  addNodeView() {
    return ReactNodeViewRenderer(InkSketchNodeView)
  },
  addCommands() {
    return {
      insertInkSketch: () => ({ commands }) =>
        commands.insertContent({
          type: this.name,
          attrs: { strokes: [], width: 720, height: 280, template: 'grid' },
        }),
    }
  },
})

function InkSketchNodeView({ node, updateAttributes, editor, deleteNode }: NodeViewProps) {
  const editable = editor.isEditable
  const strokes = Array.isArray(node.attrs.strokes) ? (node.attrs.strokes as InkStroke[]) : []
  const width = Number(node.attrs.width || 720)
  const height = Number(node.attrs.height || 280)
  const [tool, setTool] = useState<'pen' | 'highlighter' | 'eraser'>('pen')
  const [color, setColor] = useState('#172033')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const activeStrokeRef = useRef<InkStroke | null>(null)
  const drawingRef = useRef(false)

  const paint = useCallback((preview?: InkStroke | null) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    renderPaperBackground(ctx, 'grid', width, height, false)
    for (const s of strokes) renderStrokeOnContext(ctx, s)
    if (preview) renderStrokeOnContext(ctx, preview)
  }, [strokes, width, height])

  useEffect(() => { paint() }, [paint])

  function onPointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!editable) return
    const canvas = canvasRef.current
    if (!canvas) return
    event.stopPropagation()
    canvas.setPointerCapture(event.pointerId)
    const pt = normalizeInkPoint(event.clientX, event.clientY, canvas.getBoundingClientRect(), width, height, event.pressure)
    if (tool === 'eraser') {
      drawingRef.current = true
      const remaining = strokes.filter((s) => !hitTestStroke(s, pt[0], pt[1], 14))
      if (remaining.length !== strokes.length) updateAttributes({ strokes: remaining })
      return
    }
    drawingRef.current = true
    activeStrokeRef.current = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      tool,
      color,
      width: tool === 'highlighter' ? 10 : 3,
      points: [pt],
    }
    paint(activeStrokeRef.current)
  }

  function onPointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current || !editable) return
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const pt = normalizeInkPoint(event.clientX, event.clientY, rect, width, height, event.pressure)
    if (tool === 'eraser') {
      const remaining = strokes.filter((s) => !hitTestStroke(s, pt[0], pt[1], 14))
      if (remaining.length !== strokes.length) updateAttributes({ strokes: remaining })
      return
    }
    if (!activeStrokeRef.current) return
    const points: InkPoint[] = [...activeStrokeRef.current.points, pt]
    activeStrokeRef.current = { ...activeStrokeRef.current, points }
    paint(activeStrokeRef.current)
  }

  function finishStroke(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return
    drawingRef.current = false
    const canvas = canvasRef.current
    if (canvas?.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
    if (activeStrokeRef.current) {
      updateAttributes({ strokes: [...strokes, activeStrokeRef.current] })
      activeStrokeRef.current = null
    }
  }

  return (
    <NodeViewWrapper className="my-4 overflow-hidden rounded-xl border border-line bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-slate-50 px-3 py-1.5 text-xs text-slate-700" contentEditable={false}>
        <span className="mr-1 flex items-center gap-1 font-semibold text-slate-800"><PenTool className="size-3.5 text-brand" />Ink sketch</span>
        {editable && (
          <>
            <IconButton label="Sketch pen" size="icon-sm" variant={tool === 'pen' ? 'secondary' : 'ghost'} onClick={() => setTool('pen')}><PenTool className="size-3.5" /></IconButton>
            <IconButton label="Sketch highlighter" size="icon-sm" variant={tool === 'highlighter' ? 'secondary' : 'ghost'} onClick={() => setTool('highlighter')}><Highlighter className="size-3.5" /></IconButton>
            <IconButton label="Sketch eraser" size="icon-sm" variant={tool === 'eraser' ? 'secondary' : 'ghost'} onClick={() => setTool('eraser')}><Eraser className="size-3.5" /></IconButton>
            <span className="mx-1 h-4 w-px bg-slate-300" />
            {inkColorSwatches.slice(0, 6).map((swatch) => (
              <InteractiveButton
                key={swatch.value}
                aria-label={`Sketch color ${swatch.label}`}
                onClick={() => { setColor(swatch.value); if (tool === 'eraser') setTool('pen') }}
                className={cn('size-4 rounded-full border', color === swatch.value ? 'border-slate-900 ring-2 ring-brand/40' : 'border-white')}
                style={{ background: swatch.value }}
              />
            ))}
            <span className="ml-auto flex items-center gap-1">
              <IconButton label="Clear sketch" size="icon-sm" disabled={!strokes.length} onClick={() => updateAttributes({ strokes: [] })}><RotateCcw className="size-3.5" /></IconButton>
              <IconButton label="Remove sketch block" size="icon-sm" onClick={deleteNode}><Trash2 className="size-3.5 text-danger" /></IconButton>
            </span>
          </>
        )}
      </div>
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        aria-label="Document inline ink sketch canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
        className={cn('block w-full bg-white', editable ? 'cursor-crosshair' : 'cursor-default')}
        style={{ touchAction: 'none', aspectRatio: `${width} / ${height}` }}
      />
    </NodeViewWrapper>
  )
}
