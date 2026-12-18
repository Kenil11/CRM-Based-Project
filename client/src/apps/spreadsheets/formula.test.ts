import { describe, expect, it } from 'vitest'
import { columnIndexToLabel, evaluateSpreadsheet, parseCellRef } from './formula'

describe('spreadsheet client formula engine', () => {
  it('converts columns and evaluates SUM / IF / ROUND formulas', () => {
    expect(columnIndexToLabel(0)).toBe('A')
    expect(columnIndexToLabel(25)).toBe('Z')
    expect(parseCellRef('B12')).toEqual({ col: 1, row: 11 })

    const out = evaluateSpreadsheet({
      A1: { raw: '12' },
      A2: { raw: '18' },
      A3: { raw: '=SUM(A1:A2)', format: 'currency' },
      B1: { raw: '=IF(A3 > 25, ROUND(A3 / 3, 1), 0)' },
    })

    expect(out.get('A3')?.display).toBe('$30.00')
    expect(out.get('B1')?.value).toBe(10)
  })
})
