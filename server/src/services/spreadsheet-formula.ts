export interface FormulaCellInput {
  raw: string
  format?: 'auto' | 'number' | 'currency' | 'percent'
}

export interface EvaluatedCell {
  value: number | string | boolean
  error?: string
  display: string
}

export function columnIndexToLabel(index: number): string {
  let n = index
  let label = ''
  while (n >= 0) {
    label = String.fromCharCode(65 + (n % 26)) + label
    n = Math.floor(n / 26) - 1
  }
  return label
}

export function labelToColumnIndex(label: string): number {
  let index = 0
  for (let i = 0; i < label.length; i += 1) {
    index = index * 26 + (label.charCodeAt(i) - 64)
  }
  return index - 1
}

export function parseCellRef(ref: string): { col: number; row: number } | null {
  const match = /^([A-Z]{1,2})([1-9]\d{0,3})$/.exec(ref.toUpperCase())
  if (!match || !match[1] || !match[2]) return null
  const col = labelToColumnIndex(match[1])
  const row = Number(match[2]) - 1
  if (col < 0 || col > 25 || row < 0 || row > 199) return null
  return { col, row }
}

export function toCellKey(col: number, row: number): string {
  return `${columnIndexToLabel(col)}${row + 1}`
}

type Token =
  | { type: 'num'; value: number }
  | { type: 'str'; value: string }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'comma' }
  | { type: 'colon' }

function tokenize(expr: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  while (i < expr.length) {
    const ch = expr.charAt(i)
    if (/\s/.test(ch)) { i += 1; continue }
    if (ch === '(' || ch === ')') { tokens.push({ type: 'paren', value: ch }); i += 1; continue }
    if (ch === ',') { tokens.push({ type: 'comma' }); i += 1; continue }
    if (ch === ':') { tokens.push({ type: 'colon' }); i += 1; continue }
    if (ch === '<' || ch === '>' || ch === '=') {
      const two = expr.slice(i, i + 2)
      if (two === '<=' || two === '>=' || two === '<>') { tokens.push({ type: 'op', value: two }); i += 2; continue }
      tokens.push({ type: 'op', value: ch }); i += 1; continue
    }
    if ('+-*/'.includes(ch)) { tokens.push({ type: 'op', value: ch }); i += 1; continue }
    if (ch === '"') {
      i += 1
      let str = ''
      while (i < expr.length && expr.charAt(i) !== '"') {
        if (expr.charAt(i) === '\\' && i + 1 < expr.length) i += 1
        str += expr.charAt(i)
        i += 1
      }
      if (expr.charAt(i) !== '"') throw new Error('#ERROR!')
      i += 1
      tokens.push({ type: 'str', value: str })
      continue
    }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(expr.charAt(i + 1)))) {
      let numStr = ''
      while (i < expr.length && /[\d.]/.test(expr.charAt(i))) { numStr += expr.charAt(i); i += 1 }
      const num = Number(numStr)
      if (!Number.isFinite(num)) throw new Error('#ERROR!')
      tokens.push({ type: 'num', value: num })
      continue
    }
    if (/[A-Za-z_]/.test(ch)) {
      let ident = ''
      while (i < expr.length && /[A-Za-z0-9_]/.test(expr.charAt(i))) { ident += expr.charAt(i); i += 1 }
      tokens.push({ type: 'ident', value: ident.toUpperCase() })
      continue
    }
    throw new Error('#ERROR!')
  }
  return tokens
}

function asNumber(value: number | string | boolean): number {
  if (typeof value === 'number') return value
  if (typeof value === 'boolean') return value ? 1 : 0
  const trimmed = value.trim()
  if (!trimmed) return 0
  const n = Number(trimmed)
  if (!Number.isFinite(n)) throw new Error('#VALUE!')
  return n
}

export function formatCellValue(
  value: number | string | boolean,
  format: FormulaCellInput['format'] = 'auto',
  error?: string,
): string {
  if (error) return error
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  if (typeof value === 'string') return value
  if (!Number.isFinite(value)) return '#ERROR!'
  if (format === 'currency') {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value)
  }
  if (format === 'percent') {
    return `${Number((value * 100).toFixed(2))}%`
  }
  if (format === 'number') {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 }).format(value)
  }
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(6)))
}

export function evaluateSpreadsheet(cells: Record<string, FormulaCellInput>): Map<string, EvaluatedCell> {
  const memo = new Map<string, EvaluatedCell>()
  const visiting = new Set<string>()

  const evalRef = (key: string): EvaluatedCell => {
    const normalized = key.toUpperCase()
    const cached = memo.get(normalized)
    if (cached) return cached
    if (visiting.has(normalized)) return { value: '#CYCLE!', error: '#CYCLE!', display: '#CYCLE!' }

    const cell = cells[normalized]
    if (!cell || cell.raw === '') {
      const empty: EvaluatedCell = { value: '', display: '' }
      memo.set(normalized, empty)
      return empty
    }

    visiting.add(normalized)
    try {
      const raw = cell.raw.trim()
      if (!raw.startsWith('=')) {
        const numeric = raw !== '' && !Number.isNaN(Number(raw)) ? Number(raw) : null
        const value = numeric !== null && Number.isFinite(numeric) ? numeric : cell.raw
        const evaluated: EvaluatedCell = { value, display: formatCellValue(value, cell.format) }
        memo.set(normalized, evaluated)
        return evaluated
      }

      const tokens = tokenize(raw.slice(1))
      let pos = 0

      const peek = () => tokens[pos]
      const consume = () => tokens[pos++]

      const expandRange = (startRef: string, endRef: string): EvaluatedCell[] => {
        const a = parseCellRef(startRef)
        const b = parseCellRef(endRef)
        if (!a || !b) throw new Error('#REF!')
        const c1 = Math.min(a.col, b.col)
        const c2 = Math.max(a.col, b.col)
        const r1 = Math.min(a.row, b.row)
        const r2 = Math.max(a.row, b.row)
        if ((c2 - c1 + 1) * (r2 - r1 + 1) > 5000) throw new Error('#ERROR!')
        const items: EvaluatedCell[] = []
        for (let r = r1; r <= r2; r += 1) {
          for (let c = c1; c <= c2; c += 1) {
            items.push(evalRef(toCellKey(c, r)))
          }
        }
        return items
      }

      const parseFnArg = (): Array<number | string | boolean> => {
        const a = peek()
        const b = tokens[pos + 1]
        const c = tokens[pos + 2]
        if (a?.type === 'ident' && b?.type === 'colon' && c?.type === 'ident') {
          pos += 3
          return expandRange(a.value, c.value).map((entry) => {
            if (entry.error) throw new Error(entry.error)
            return entry.value
          })
        }
        return [parseComparison()]
      }

      const callFunction = (name: string): number | string | boolean => {
        consume() // '('
        const args: Array<number | string | boolean> = []
        const firstTok = peek()
        if (!(firstTok?.type === 'paren' && firstTok.value === ')')) {
          args.push(...parseFnArg())
          while (peek()?.type === 'comma') {
            consume()
            args.push(...parseFnArg())
          }
        }
        const close = consume()
        if (!(close?.type === 'paren' && close.value === ')')) throw new Error('#ERROR!')

        const numericArgs = args
          .filter((val) => val !== '' && typeof val !== 'boolean')
          .map((val) => (typeof val === 'number' ? val : Number(val)))
          .filter((val) => Number.isFinite(val))

        switch (name) {
          case 'SUM': return numericArgs.reduce((acc, n) => acc + n, 0)
          case 'AVERAGE':
          case 'AVG':
            if (!numericArgs.length) throw new Error('#DIV/0!')
            return numericArgs.reduce((acc, n) => acc + n, 0) / numericArgs.length
          case 'MIN': return numericArgs.length ? Math.min(...numericArgs) : 0
          case 'MAX': return numericArgs.length ? Math.max(...numericArgs) : 0
          case 'COUNT': return numericArgs.length
          case 'COUNTA': return args.filter((val) => val !== '').length
          case 'ABS': {
            const first = args[0]
            if (args.length !== 1 || first === undefined) throw new Error('#VALUE!')
            return Math.abs(asNumber(first))
          }
          case 'ROUND': {
            const first = args[0]
            if (args.length < 1 || args.length > 2 || first === undefined) throw new Error('#VALUE!')
            const val = asNumber(first)
            const second = args[1]
            const digits = second !== undefined ? Math.trunc(asNumber(second)) : 0
            const factor = 10 ** Math.max(-6, Math.min(10, digits))
            return Math.round(val * factor) / factor
          }
          case 'IF': {
            const first = args[0]
            const second = args[1]
            if (args.length < 2 || args.length > 3 || first === undefined || second === undefined) throw new Error('#VALUE!')
            const cond = Boolean(typeof first === 'string' ? first.length > 0 && first.toUpperCase() !== 'FALSE' : first)
            return cond ? second : (args[2] ?? false)
          }
          default: throw new Error('#NAME?')
        }
      }

      const parsePrimary = (): number | string | boolean => {
        const tok = peek()
        if (!tok) throw new Error('#ERROR!')
        if (tok.type === 'num' || tok.type === 'str') { consume(); return tok.value }
        if (tok.type === 'paren' && tok.value === '(') {
          consume()
          const inner = parseComparison()
          const close = consume()
          if (!(close?.type === 'paren' && close.value === ')')) throw new Error('#ERROR!')
          return inner
        }
        if (tok.type === 'ident') {
          consume()
          const next = peek()
          if (next?.type === 'paren' && next.value === '(') return callFunction(tok.value)
          if (tok.value === 'TRUE') return true
          if (tok.value === 'FALSE') return false
          if (!parseCellRef(tok.value)) throw new Error('#REF!')
          const target = evalRef(tok.value)
          if (target.error) throw new Error(target.error)
          return target.value === '' ? 0 : target.value
        }
        throw new Error('#ERROR!')
      }

      const parseUnary = (): number | string | boolean => {
        const tok = peek()
        if (tok?.type === 'op' && (tok.value === '+' || tok.value === '-')) {
          consume()
          const val = asNumber(parseUnary())
          return tok.value === '-' ? -val : val
        }
        return parsePrimary()
      }

      const parseMul = (): number | string | boolean => {
        let left = parseUnary()
        while (true) {
          const tok = peek()
          if (!(tok?.type === 'op' && (tok.value === '*' || tok.value === '/'))) break
          consume()
          const right = asNumber(parseUnary())
          const l = asNumber(left)
          if (tok.value === '/') {
            if (right === 0) throw new Error('#DIV/0!')
            left = l / right
          } else {
            left = l * right
          }
        }
        return left
      }

      const parseAdd = (): number | string | boolean => {
        let left = parseMul()
        while (true) {
          const tok = peek()
          if (!(tok?.type === 'op' && (tok.value === '+' || tok.value === '-'))) break
          consume()
          const right = asNumber(parseMul())
          const l = asNumber(left)
          left = tok.value === '+' ? l + right : l - right
        }
        return left
      }

      const parseComparison = (): number | string | boolean => {
        let left = parseAdd()
        const tok = peek()
        if (tok?.type === 'op' && ['=', '<>', '<', '<=', '>', '>='].includes(tok.value)) {
          consume()
          const right = parseAdd()
          switch (tok.value) {
            case '=': left = left === right; break
            case '<>': left = left !== right; break
            case '<': left = asNumber(left) < asNumber(right); break
            case '<=': left = asNumber(left) <= asNumber(right); break
            case '>': left = asNumber(left) > asNumber(right); break
            case '>=': left = asNumber(left) >= asNumber(right); break
          }
        }
        return left
      }

      const value = parseComparison()
      if (pos < tokens.length) throw new Error('#ERROR!')
      const evaluated: EvaluatedCell = { value, display: formatCellValue(value, cell.format) }
      memo.set(normalized, evaluated)
      return evaluated
    } catch (error) {
      const code = error instanceof Error && error.message.startsWith('#') ? error.message : '#ERROR!'
      const failed: EvaluatedCell = { value: code, error: code, display: code }
      memo.set(normalized, failed)
      return failed
    } finally {
      visiting.delete(normalized)
    }
  }

  for (const key of Object.keys(cells)) {
    evalRef(key)
  }
  return memo
}

export function spreadsheetToCsv(cells: Record<string, FormulaCellInput>): string {
  const evaluated = evaluateSpreadsheet(cells)
  let maxCol = 0
  let maxRow = 0
  for (const key of Object.keys(cells)) {
    if (!cells[key]?.raw) continue
    const ref = parseCellRef(key)
    if (ref) {
      maxCol = Math.max(maxCol, ref.col)
      maxRow = Math.max(maxRow, ref.row)
    }
  }
  const escapeCsv = (rawValue: string) => {
    const text = /^[=+\-@]/.test(rawValue) ? `'${rawValue}` : rawValue
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }
  const lines: string[] = []
  for (let r = 0; r <= maxRow; r += 1) {
    const cols: string[] = []
    for (let c = 0; c <= maxCol; c += 1) {
      const key = toCellKey(c, r)
      const val = evaluated.get(key)?.display ?? ''
      cols.push(escapeCsv(val))
    }
    lines.push(cols.join(','))
  }
  return lines.join('\r\n')
}
