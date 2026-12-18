import { describe, expect, it } from 'vitest'
import { hitTestStroke, normalizeInkPoint } from './ink-render'
import type { InkStroke } from './ink-types'

describe('digital ink engine helpers', () => {
  it('hit-tests ink strokes cleanly along segments and endpoints', () => {
    const stroke: InkStroke = {
      id: 's1',
      tool: 'pen',
      color: '#2563eb',
      width: 4,
      points: [[100, 100, 0.5], [200, 100, 0.5], [200, 200, 0.5]],
    }
    expect(hitTestStroke(stroke, 150, 105, 12)).toBe(true)
    expect(hitTestStroke(stroke, 205, 150, 12)).toBe(true)
    expect(hitTestStroke(stroke, 120, 180, 12)).toBe(false)
  })

  it('scales pointer coordinates onto canonical canvas coordinates', () => {
    const rect = { left: 20, top: 40, width: 480, height: 620 } as DOMRect
    const pt = normalizeInkPoint(260, 350, rect, 960, 1240, 0.8)
    expect(pt).toEqual([480, 620, 0.8])
  })
})
