import type { InkPageMeta, InkPoint, InkStroke, PaperTemplate } from './ink-types'

function distanceSquaredToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  if (dx === 0 && dy === 0) return (px - ax) ** 2 + (py - ay) ** 2
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
  const projX = ax + t * dx
  const projY = ay + t * dy
  return (px - projX) ** 2 + (py - projY) ** 2
}

export function hitTestStroke(stroke: InkStroke, x: number, y: number, radius = 14): boolean {
  const pts = stroke.points
  if (!pts.length) return false
  const hitRadiusSq = (radius + (stroke.tool === 'highlighter' ? stroke.width : stroke.width / 2)) ** 2
  if (pts.length === 1) {
    const [ax, ay] = pts[0]!
    return (x - ax) ** 2 + (y - ay) ** 2 <= hitRadiusSq
  }
  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i]!
    const b = pts[i + 1]!
    if (distanceSquaredToSegment(x, y, a[0], a[1], b[0], b[1]) <= hitRadiusSq) return true
  }
  return false
}

export function renderStrokeOnContext(ctx: CanvasRenderingContext2D, stroke: InkStroke) {
  const pts = stroke.points
  if (!pts.length) return
  const isHighlighter = stroke.tool === 'highlighter'
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = stroke.color || '#172033'
  ctx.fillStyle = stroke.color || '#172033'
  ctx.globalAlpha = isHighlighter ? 0.34 : 1

  const baseWidth = Math.max(1, stroke.width) * (isHighlighter ? 2.2 : 1)
  if (pts.length === 1) {
    const p = pts[0]!
    ctx.beginPath()
    ctx.arc(p[0], p[1], baseWidth / 2, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    return
  }

  for (let i = 1; i < pts.length; i += 1) {
    const prev = pts[i - 1]!
    const curr = pts[i]!
    const next = pts[i + 1]
    const pressure = typeof curr[2] === 'number' && curr[2] > 0 ? curr[2] : 0.5
    const widthScale = isHighlighter ? 1 : 0.65 + pressure * 0.7
    ctx.lineWidth = Math.max(0.75, baseWidth * widthScale)
    ctx.beginPath()
    if (i === 1) {
      ctx.moveTo(prev[0], prev[1])
    } else {
      const prevPrev = pts[i - 2]!
      ctx.moveTo((prevPrev[0] + prev[0]) / 2, (prevPrev[1] + prev[1]) / 2)
    }
    const midX = next ? (curr[0] + next[0]) / 2 : curr[0]
    const midY = next ? (curr[1] + next[1]) / 2 : curr[1]
    ctx.quadraticCurveTo(curr[0], curr[1], midX, midY)
    ctx.stroke()
  }
  ctx.restore()
}

export function renderPaperBackground(
  ctx: CanvasRenderingContext2D,
  template: PaperTemplate,
  width: number,
  height: number,
  darkBoard: boolean,
) {
  ctx.save()
  ctx.fillStyle = darkBoard ? '#131926' : '#ffffff'
  ctx.fillRect(0, 0, width, height)

  const lineColor = darkBoard ? 'rgba(148, 163, 184, 0.16)' : 'rgba(148, 163, 184, 0.34)'
  const dotColor = darkBoard ? 'rgba(148, 163, 184, 0.28)' : 'rgba(148, 163, 184, 0.5)'

  if (template === 'lined' || template === 'grid') {
    const step = 36
    ctx.strokeStyle = lineColor
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let y = step; y < height; y += step) {
      ctx.moveTo(0, y + 0.5)
      ctx.lineTo(width, y + 0.5)
    }
    if (template === 'grid') {
      for (let x = step; x < width; x += step) {
        ctx.moveTo(x + 0.5, 0)
        ctx.lineTo(x + 0.5, height)
      }
    }
    ctx.stroke()
  } else if (template === 'dotted') {
    const step = 32
    ctx.fillStyle = dotColor
    for (let y = step; y < height; y += step) {
      for (let x = step; x < width; x += step) {
        ctx.beginPath()
        ctx.arc(x, y, 1.35, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  ctx.restore()
}

export async function exportInkPageToPngBlob(
  page: InkPageMeta,
  strokes: InkStroke[],
  darkBoard: boolean,
): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = page.width
  canvas.height = page.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context is unavailable.')
  renderPaperBackground(ctx, page.template, page.width, page.height, darkBoard)
  for (const stroke of strokes) renderStrokeOnContext(ctx, stroke)
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Failed to render PNG.'))), 'image/png')
  })
}

export function normalizeInkPoint(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  canvasWidth: number,
  canvasHeight: number,
  pressure?: number,
): InkPoint {
  const x = ((clientX - rect.left) / Math.max(1, rect.width)) * canvasWidth
  const y = ((clientY - rect.top) / Math.max(1, rect.height)) * canvasHeight
  const clampedPressure = typeof pressure === 'number' && pressure > 0 ? Math.min(1, Math.max(0.05, pressure)) : 0.5
  return [Number(x.toFixed(1)), Number(y.toFixed(1)), Number(clampedPressure.toFixed(2))]
}
