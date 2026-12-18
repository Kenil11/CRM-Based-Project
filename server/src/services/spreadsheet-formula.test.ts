import { describe, expect, it } from 'vitest'
import { evaluateSpreadsheet, spreadsheetToCsv } from './spreadsheet-formula.js'

describe('spreadsheet formula evaluator', () => {
  it('evaluates arithmetic, cell references, and range aggregations safely', () => {
    const result = evaluateSpreadsheet({
      A1: { raw: '100' },
      A2: { raw: '200' },
      A3: { raw: '=SUM(A1:A2)', format: 'currency' },
      B1: { raw: '=AVERAGE(A1:A2)' },
      B2: { raw: '=(B1 + 50) / 2' },
    })

    expect(result.get('A3')?.value).toBe(300)
    expect(result.get('A3')?.display).toBe('$300.00')
    expect(result.get('B1')?.value).toBe(150)
    expect(result.get('B2')?.value).toBe(100)
  })

  it('catches circular references and division by zero cleanly', () => {
    const result = evaluateSpreadsheet({
      A1: { raw: '=B1 + 1' },
      B1: { raw: '=A1 + 1' },
      C1: { raw: '=10 / 0' },
    })

    expect(result.get('A1')?.error).toBe('#CYCLE!')
    expect(result.get('B1')?.error).toBe('#CYCLE!')
    expect(result.get('C1')?.error).toBe('#DIV/0!')
  })

  it('exports evaluated grid rows into RFC 4180 CSV', () => {
    const csv = spreadsheetToCsv({
      A1: { raw: 'Item' },
      B1: { raw: 'Total' },
      A2: { raw: 'Alpha, Inc.' },
      B2: { raw: '=10+15' },
    })

    expect(csv).toBe('Item,Total\r\n"Alpha, Inc.",25')
  })
})
