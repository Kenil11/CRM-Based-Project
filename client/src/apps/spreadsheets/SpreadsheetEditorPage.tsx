import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  AlignCenter, AlignLeft, AlignRight, ArrowLeft, Bold, Check, CloudOff, Download,
  LoaderCircle, Plus, Share2, Table2,
} from 'lucide-react'
import { api, ApiError, apiBlob } from '../../core/api'
import { useAuth } from '../../core/auth'
import { keys, queryClient } from '../../core/query'
import {
  canEdit, canOwn, type CellAlign, type CellFormat, type SpreadsheetCell, type SpreadsheetDetail,
} from '../../core/types'
import { useToast } from '../../core/toast'
import { Badge, Button, ErrorState, IconButton, LoadingState, Select } from '../../components/ui'
import { cn, downloadBlob } from '../../lib/utils'
import { columnIndexToLabel, evaluateSpreadsheet, toCellKey } from './formula'
import { PlanTimeButton } from '../calendar/PlanTimeButton'
import { SpreadsheetShareDialog } from './SpreadsheetShareDialog'

type SheetSaveState = 'Saved' | 'Saving' | 'Error'
const channelName = 'northstar-workspace'

export default function SpreadsheetEditorPage() {
  const { sheetId = '' } = useParams()
  const navigate = useNavigate()
  const detail = useQuery({
    queryKey: keys.spreadsheet(sheetId),
    queryFn: () => api<{ spreadsheet: SpreadsheetDetail }>(`/spreadsheets/${sheetId}`),
    enabled: Boolean(sheetId),
    retry: false,
  })

  if (detail.isLoading) return <div className="grid h-full place-items-center"><LoadingState label="Opening spreadsheet" /></div>
  if (detail.isError || !detail.data) {
    return (
      <ErrorState
        title="Spreadsheet unavailable"
        description="It may have been deleted or your access may have changed."
        retry={() => navigate('/spreadsheets')}
      />
    )
  }
  if (detail.data.spreadsheet.isDeleted) {
    return (
      <ErrorState
        title="This spreadsheet is in Trash"
        description="Restore it from Spreadsheets before editing."
        retry={() => navigate('/spreadsheets?view=trash')}
      />
    )
  }

  return <SpreadsheetWorkspace key={sheetId} initial={detail.data.spreadsheet} />
}

function SpreadsheetWorkspace({ initial }: { initial: SpreadsheetDetail }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const editable = canEdit(initial.effectivePermission, user)

  const [title, setTitle] = useState(initial.title)
  const [columns, setColumns] = useState(initial.columns)
  const [rows, setRows] = useState(initial.rows)
  const [cells, setCells] = useState<Record<string, SpreadsheetCell>>(initial.cells || {})
  const [saveState, setSaveState] = useState<SheetSaveState>('Saved')
  const [activeCoord, setActiveCoord] = useState<{ col: number; row: number }>({ col: 0, row: 0 })
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [draftValue, setDraftValue] = useState('')
  const [shareOpen, setShareOpen] = useState(false)

  const revisionRef = useRef(initial.revision)
  const pendingRef = useRef<{ title?: string; columns?: number; rows?: number; cells?: Record<string, SpreadsheetCell> } | null>(null)
  const timerRef = useRef<number | undefined>(undefined)
  const cellInputRef = useRef<HTMLInputElement>(null)
  const cellRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const gridViewportRef = useRef<HTMLDivElement>(null)
  const [viewportColumnCount, setViewportColumnCount] = useState(initial.columns)

  useEffect(() => {
    const viewport = gridViewportRef.current
    if (!viewport) return
    const updateColumnCount = () => {
      const count = Math.ceil(Math.max(0, viewport.clientWidth - 72) / 112)
      setViewportColumnCount(Math.max(1, Math.min(26, count)))
    }
    updateColumnCount()
    const observer = new ResizeObserver(updateColumnCount)
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [])

  const visibleColumns = Math.max(columns, viewportColumnCount)

  useEffect(() => {
    document.title = `${title || 'Untitled spreadsheet'} · Northstar`
  }, [title])

  useEffect(() => {
    const channel = new BroadcastChannel(channelName)
    channel.onmessage = (event: MessageEvent<{ type: string; sheetId?: string }>) => {
      if (event.data?.type === 'sheet-updated' && event.data.sheetId === initial.id) {
        void queryClient.invalidateQueries({ queryKey: keys.spreadsheet(initial.id) })
      }
    }
    return () => channel.close()
  }, [initial.id])

  const patch = useMutation({
    mutationFn: async (body: { title?: string; columns?: number; rows?: number; cells?: Record<string, SpreadsheetCell> }) => {
      const response = await api<{ spreadsheet: SpreadsheetDetail }>(`/spreadsheets/${initial.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: { ...body, revision: revisionRef.current },
      })
      revisionRef.current = response.spreadsheet.revision
      queryClient.setQueryData(keys.spreadsheet(initial.id), { spreadsheet: response.spreadsheet })
      void queryClient.invalidateQueries({ queryKey: ['spreadsheets'] })
      void queryClient.invalidateQueries({ queryKey: keys.dashboard })
      try {
        const channel = new BroadcastChannel(channelName)
        channel.postMessage({ type: 'sheet-updated', sheetId: initial.id })
        channel.close()
      } catch { /* BroadcastChannel optional */ }
      return response
    },
    onSuccess: ({ spreadsheet }) => {
      setSaveState(pendingRef.current ? 'Saving' : 'Saved')
      if (!pendingRef.current) {
        setTitle(spreadsheet.title)
        setColumns(spreadsheet.columns)
        setRows(spreadsheet.rows)
        setCells(spreadsheet.cells || {})
      }
    },
    onError: (error: Error) => {
      setSaveState('Error')
      if (error instanceof ApiError && error.code === 'CONFLICT') {
        const current = error.details?.current as SpreadsheetDetail | undefined
        if (current) {
          revisionRef.current = current.revision
          setTitle(current.title)
          setColumns(current.columns)
          setRows(current.rows)
          setCells(current.cells || {})
          queryClient.setQueryData(keys.spreadsheet(initial.id), { spreadsheet: current })
        }
        toast.push({
          title: 'Spreadsheet updated elsewhere',
          description: 'Refreshed the latest workbook state.',
          tone: 'error',
        })
        return
      }
      toast.push({ title: 'Could not save spreadsheet', description: error.message, tone: 'error' })
    },
  })

  const scheduleSave = useCallback((nextPatch: { title?: string; columns?: number; rows?: number; cells?: Record<string, SpreadsheetCell> }, immediate = false) => {
    if (!editable) return
    pendingRef.current = { ...(pendingRef.current ?? {}), ...nextPatch }
    setSaveState('Saving')
    window.clearTimeout(timerRef.current)
    const run = () => {
      const payload = pendingRef.current
      pendingRef.current = null
      if (payload) patch.mutate(payload)
    }
    if (immediate) run()
    else timerRef.current = window.setTimeout(run, 400)
  }, [editable, patch])

  useEffect(() => () => {
    window.clearTimeout(timerRef.current)
    if (pendingRef.current && editable) {
      const payload = pendingRef.current
      pendingRef.current = null
      patch.mutate(payload)
    }
  }, []) // flush latest unsaved patch on unmount only

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        if (pendingRef.current) {
          window.clearTimeout(timerRef.current)
          const payload = pendingRef.current
          pendingRef.current = null
          patch.mutate(payload)
        }
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [patch])

  const activeKey = toCellKey(activeCoord.col, activeCoord.row)
  const activeCell = cells[activeKey]
  const evaluated = useMemo(() => evaluateSpreadsheet(cells), [cells])
  const activeEvaluated = evaluated.get(activeKey)

  useEffect(() => {
    if (editingKey && cellInputRef.current) {
      cellInputRef.current.focus()
    }
  }, [editingKey])

  function updateCellMap(mutator: (prev: Record<string, SpreadsheetCell>) => Record<string, SpreadsheetCell>, immediate = false) {
    if (!editable) return
    setCells((prev) => {
      const next = mutator(prev)
      scheduleSave({ cells: next }, immediate)
      return next
    })
  }

  function commitRawValue(key: string, raw: string) {
    updateCellMap((prev) => {
      const existing = prev[key]
      const cleanedRaw = raw
      const next = { ...prev }
      if (!cleanedRaw && !existing?.bold && !existing?.align && (!existing?.format || existing.format === 'auto')) {
        delete next[key]
      } else {
        next[key] = { ...existing, raw: cleanedRaw }
      }
      return next
    })
  }

  function startEditing(key: string, seedText?: string) {
    if (!editable) return
    setEditingKey(key)
    setDraftValue(seedText ?? cells[key]?.raw ?? '')
  }

  function commitInlineEdit(moveDelta?: { dCol?: number; dRow?: number }) {
    if (!editingKey) return
    commitRawValue(editingKey, draftValue)
    setEditingKey(null)
    if (moveDelta) {
      moveSelection(moveDelta.dCol ?? 0, moveDelta.dRow ?? 0)
    }
  }

  function moveSelection(dCol: number, dRow: number) {
    setActiveCoord((prev) => {
      const col = Math.max(0, Math.min(visibleColumns - 1, prev.col + dCol))
      const row = Math.max(0, Math.min(rows - 1, prev.row + dRow))
      const nextKey = toCellKey(col, row)
      window.requestAnimationFrame(() => cellRefs.current[nextKey]?.focus())
      return { col, row }
    })
  }

  function selectCell(col: number, row: number) {
    setActiveCoord({ col, row })
    if (editable && col >= columns) {
      const nextColumns = col + 1
      setColumns(nextColumns)
      scheduleSave({ columns: nextColumns })
    }
  }

  function toggleBold() {
    updateCellMap((prev) => {
      const curr = prev[activeKey]
      const nextBold = !curr?.bold
      const next = { ...prev }
      next[activeKey] = { ...curr, raw: curr?.raw ?? '', bold: nextBold }
      return next
    })
  }

  function setAlignment(align: CellAlign) {
    updateCellMap((prev) => {
      const curr = prev[activeKey]
      return { ...prev, [activeKey]: { ...curr, raw: curr?.raw ?? '', align } }
    })
  }

  function setCellFormat(format: CellFormat) {
    updateCellMap((prev) => {
      const curr = prev[activeKey]
      return { ...prev, [activeKey]: { ...curr, raw: curr?.raw ?? '', format } }
    })
  }

  function addRow() {
    if (!editable || rows >= 200) return
    const nextRows = Math.min(200, rows + 5)
    setRows(nextRows)
    scheduleSave({ rows: nextRows }, true)
  }

  function addColumn() {
    if (!editable || columns >= 26) return
    const nextCols = Math.min(26, columns + 1)
    setColumns(nextCols)
    scheduleSave({ columns: nextCols }, true)
  }

  async function handleExportCsv() {
    try {
      const { blob } = await apiBlob(`/spreadsheets/${initial.id}/export?format=csv`)
      const safeName = title.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim() || 'spreadsheet'
      downloadBlob(blob, `${safeName}.csv`)
      toast.push({ title: 'CSV export ready' })
    } catch (error) {
      toast.push({ title: 'Could not export CSV', description: error instanceof Error ? error.message : 'Try again.', tone: 'error' })
    }
  }

  return (
    <div className="flex h-full min-w-0 flex-col bg-canvas">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-panel px-3">
        <IconButton label="Back to spreadsheets" onClick={() => navigate('/spreadsheets')}>
          <ArrowLeft className="size-4" />
        </IconButton>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--tool-soft)] text-[var(--tool-ink)]" data-tool="spreadsheets">
          <Table2 className="size-4" />
        </span>
        <input
          value={title}
          readOnly={!editable}
          maxLength={150}
          onChange={(e) => { setTitle(e.target.value); setSaveState('Saving') }}
          onBlur={() => {
            const trimmed = title.trim()
            if (trimmed && trimmed !== initial.title) scheduleSave({ title: trimmed }, true)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur()
            }
          }}
          className="min-w-0 max-w-lg flex-1 truncate rounded-md bg-transparent px-2 py-1 text-sm font-semibold outline-none hover:bg-canvas focus:bg-canvas focus:ring-2 focus:ring-brand/20"
          aria-label="Spreadsheet title"
        />
        <span
          className={cn(
            'flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px]',
            saveState === 'Error' ? 'bg-red-500/10 text-danger' : 'text-muted',
          )}
          aria-live="polite"
        >
          {saveState === 'Saving' ? <LoaderCircle className="size-3 animate-spin" /> : saveState === 'Saved' ? <Check className="size-3 text-emerald-600" /> : <CloudOff className="size-3" />}
          {saveState}
        </span>
        {saveState === 'Error' && (
          <Button size="sm" variant="secondary" onClick={() => scheduleSave({ title: title.trim() || initial.title, rows, columns, cells }, true)}>
            Retry save
          </Button>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          <Badge tone={editable ? 'success' : 'neutral'}>{editable ? 'Editing' : 'View only'}</Badge>
          <PlanTimeButton type="spreadsheet" id={initial.id} title={title} />
          {canOwn(initial.effectivePermission) && (
            <Button variant="secondary" size="sm" onClick={() => setShareOpen(true)}>
              <Share2 className="size-4" />
              Share
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => void handleExportCsv()}>
            <Download className="size-4" />
            Export CSV
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-4 py-2">
        <div className="flex items-center gap-1 border-r border-line pr-2">
          <Button
            size="sm"
            variant={activeCell?.bold ? 'secondary' : 'ghost'}
            aria-label="Bold cell"
            aria-pressed={Boolean(activeCell?.bold)}
            disabled={!editable}
            onClick={toggleBold}
          >
            <Bold className="size-4" />
          </Button>
          <Button
            size="sm"
            variant={!activeCell?.align || activeCell.align === 'left' ? 'secondary' : 'ghost'}
            aria-label="Align left"
            disabled={!editable}
            onClick={() => setAlignment('left')}
          >
            <AlignLeft className="size-4" />
          </Button>
          <Button
            size="sm"
            variant={activeCell?.align === 'center' ? 'secondary' : 'ghost'}
            aria-label="Align center"
            disabled={!editable}
            onClick={() => setAlignment('center')}
          >
            <AlignCenter className="size-4" />
          </Button>
          <Button
            size="sm"
            variant={activeCell?.align === 'right' ? 'secondary' : 'ghost'}
            aria-label="Align right"
            disabled={!editable}
            onClick={() => setAlignment('right')}
          >
            <AlignRight className="size-4" />
          </Button>
          <Select
            aria-label="Number format"
            value={activeCell?.format ?? 'auto'}
            disabled={!editable}
            onChange={(e) => setCellFormat(e.target.value as CellFormat)}
            className="h-8 w-28 text-xs"
          >
            <option value="auto">Auto</option>
            <option value="number">Number</option>
            <option value="currency">Currency</option>
            <option value="percent">Percent</option>
          </Select>
        </div>

        <div className="flex min-w-60 flex-1 items-center gap-2">
          <span className="inline-flex h-8 min-w-12 items-center justify-center rounded-md border border-line bg-canvas px-2 text-xs font-semibold tabular-nums">
            {activeKey}
          </span>
          <span className="text-xs font-semibold italic text-muted" aria-hidden="true">fx</span>
          <input
            aria-label="Formula bar"
            readOnly={!editable}
            value={editingKey === activeKey ? draftValue : (activeCell?.raw ?? '')}
            onChange={(e) => {
              const value = e.target.value
              if (editingKey === activeKey) setDraftValue(value)
              commitRawValue(activeKey, value)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                moveSelection(0, 1)
              }
            }}
            placeholder={editable ? 'Enter value or formula (e.g. =SUM(B2:B4))' : 'Read-only'}
            className="h-8 flex-1 rounded-lg border border-line bg-canvas px-2.5 text-sm outline-none focus:border-brand"
          />
          {activeEvaluated?.display && activeCell?.raw.startsWith('=') && (
            <span className={cn('text-xs font-medium', activeEvaluated.error ? 'text-danger' : 'text-muted')}>
              = {activeEvaluated.display}
            </span>
          )}
        </div>

        {editable && (
          <div className="flex items-center gap-1 border-l border-line pl-2">
            <Button size="sm" variant="ghost" disabled={rows >= 200} onClick={addRow}>
              <Plus className="size-3.5" />
              Rows
            </Button>
            <Button size="sm" variant="ghost" disabled={columns >= 26} onClick={addColumn}>
              <Plus className="size-3.5" />
              Column
            </Button>
          </div>
        )}
      </div>

      <div ref={gridViewportRef} className="min-h-0 flex-1 overflow-auto p-3">
        <div role="grid" aria-label={title} className="inline-block overflow-hidden rounded-xl border border-line bg-panel shadow-sm">
          <table
            className="table-fixed border-collapse text-sm"
            style={{ width: `${48 + (visibleColumns * 112)}px` }}
          >
            <colgroup>
              <col style={{ width: '48px' }} />
              {Array.from({ length: visibleColumns }).map((_, col) => <col key={col} style={{ width: '112px' }} />)}
            </colgroup>
            <thead className="sticky top-0 z-10 bg-canvas">
              <tr>
                <th className="sticky left-0 z-20 h-8 w-12 border-b border-r border-line bg-canvas text-[11px] font-semibold text-muted" />
                {Array.from({ length: visibleColumns }).map((_, col) => (
                  <th
                    key={col}
                    className={cn(
                      'h-8 border-b border-r border-line px-2 text-center text-xs font-semibold',
                      activeCoord.col === col ? 'bg-brand-soft text-brand' : 'text-muted',
                    )}
                  >
                    {columnIndexToLabel(col)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: rows }).map((_, row) => (
                <tr key={row}>
                  <th
                    className={cn(
                      'sticky left-0 z-10 h-9 w-12 border-b border-r border-line px-2 text-center text-xs font-semibold tabular-nums',
                      activeCoord.row === row ? 'bg-brand-soft text-brand' : 'bg-canvas text-muted',
                    )}
                  >
                    {row + 1}
                  </th>
                  {Array.from({ length: visibleColumns }).map((__, col) => {
                    const key = toCellKey(col, row)
                    const cell = cells[key]
                    const evalCell = evaluated.get(key)
                    const isSelected = activeCoord.col === col && activeCoord.row === row
                    const isEditing = editingKey === key
                    const alignClass = cell?.align === 'right' ? 'text-right' : cell?.align === 'center' ? 'text-center' : 'text-left'
                    return (
                      <td
                        key={key}
                        className={cn(
                          'relative h-9 border-b border-r border-line p-0 align-middle',
                          isSelected && 'ring-2 ring-inset ring-brand bg-brand-soft/20',
                        )}
                      >
                        {isEditing ? (
                          <input
                            ref={cellInputRef}
                            aria-label={`Edit cell ${key}`}
                            value={draftValue}
                            onChange={(e) => setDraftValue(e.target.value)}
                            onBlur={() => commitInlineEdit()}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                commitInlineEdit({ dRow: 1 })
                              } else if (e.key === 'Tab') {
                                e.preventDefault()
                                commitInlineEdit({ dCol: e.shiftKey ? -1 : 1 })
                              } else if (e.key === 'Escape') {
                                e.preventDefault()
                                setEditingKey(null)
                                window.requestAnimationFrame(() => cellRefs.current[key]?.focus())
                              }
                            }}
                            className="size-full bg-panel px-2 text-sm outline-none"
                          />
                        ) : (
                          <div
                            ref={(el) => { cellRefs.current[key] = el }}
                            role="gridcell"
                            tabIndex={isSelected ? 0 : -1}
                            aria-selected={isSelected}
                            aria-label={`Cell ${key}`}
                            onClick={() => selectCell(col, row)}
                            onDoubleClick={() => startEditing(key)}
                            onKeyDown={(e) => {
                              if (e.key === 'ArrowUp') { e.preventDefault(); moveSelection(0, -1) }
                              else if (e.key === 'ArrowDown') { e.preventDefault(); moveSelection(0, 1) }
                              else if (e.key === 'ArrowLeft') { e.preventDefault(); moveSelection(-1, 0) }
                              else if (e.key === 'ArrowRight') { e.preventDefault(); moveSelection(1, 0) }
                              else if (e.key === 'Tab') { e.preventDefault(); moveSelection(e.shiftKey ? -1 : 1, 0) }
                              else if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); startEditing(key) }
                              else if ((e.key === 'Delete' || e.key === 'Backspace') && editable) {
                                e.preventDefault()
                                commitRawValue(key, '')
                              } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && editable) {
                                e.preventDefault()
                                startEditing(key, e.key)
                              }
                            }}
                            className={cn(
                              'flex h-full cursor-cell items-center truncate px-2 text-sm outline-none',
                              alignClass === 'text-right' ? 'justify-end' : alignClass === 'text-center' ? 'justify-center' : 'justify-start',
                              cell?.bold && 'font-semibold',
                              evalCell?.error && 'text-danger',
                            )}
                          >
                            <span className="truncate tabular-nums">{evalCell?.display ?? ''}</span>
                          </div>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <footer className="flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line bg-panel px-4 py-1 text-[11px] text-muted">
        <div className="flex items-center gap-4">
          <span>{rows} rows × {columns} columns</span>
          <span>Selected {activeKey}</span>
        </div>
        <span className="hidden lg:inline">Formulas: =SUM, =AVERAGE, =MIN, =MAX, =COUNT, =ROUND, =IF</span>
      </footer>

      <SpreadsheetShareDialog spreadsheet={initial} open={shareOpen} onClose={() => setShareOpen(false)} />
    </div>
  )
}
