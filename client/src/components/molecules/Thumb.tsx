import { cn } from '../../lib/utils'

const frame = 'relative h-36 overflow-hidden rounded-t-[calc(1.35rem-1px)] bg-[var(--tool-soft)]'
const paper = 'absolute inset-x-6 top-5 h-40 rounded-t-lg bg-white shadow-page transition-transform duration-200 ease-out group-hover:-translate-y-1.5'

/** A page showing the opening lines of the document. */
export function DocumentThumb({ excerpt }: { excerpt: string }) {
  return (
    <div className={frame} data-tool="documents">
      <div className={cn(paper, 'px-4 py-3.5')}>
        {excerpt
          ? <p className="line-clamp-5 text-[11px] leading-[1.6] text-slate-600">{excerpt}</p>
          : <p className="text-[11px] text-slate-500">Blank page</p>}
      </div>
    </div>
  )
}

/** A grid that fills up as cells are populated. */
export function SheetThumb({ rows, columns, cellCount }: { rows: number; columns: number; cellCount: number }) {
  const across = Math.max(1, Math.min(columns, 5))
  const down = Math.max(1, Math.min(rows, 6))
  return (
    <div className={frame} data-tool="spreadsheets" aria-hidden="true">
      <div className={cn(paper, 'grid content-start overflow-hidden')} style={{ gridTemplateColumns: `repeat(${across}, 1fr)` }}>
        {Array.from({ length: across * down }, (_, index) => (
          <span key={index} className={cn('flex h-6 items-center border-b border-r border-slate-200 px-1.5', index < across && 'bg-[#e3f6ee]')}>
            {index < cellCount && <i className={cn('h-1.5 rounded-full', index < across ? 'w-4/5 bg-[#0a8f64]' : 'w-3/5 bg-slate-300')} />}
          </span>
        ))}
      </div>
    </div>
  )
}

/** Dotted canvas paper with the board's text and a marker stroke. */
export function BoardThumb({ excerpt }: { excerpt: string }) {
  return (
    <div className={frame} data-tool="whiteboards">
      <div className={cn(paper, 'bg-[radial-gradient(#cbd0dc_1px,transparent_1px)] bg-[length:12px_12px] px-4 py-3')}>
        <p className="line-clamp-2 w-fit bg-white text-[11px] leading-[1.6] text-slate-600">{excerpt || 'Empty canvas'}</p>
        <svg viewBox="0 0 160 44" className="mt-2 h-11 w-4/5" fill="none" stroke="#e0403f" strokeWidth="4" strokeLinecap="round" aria-hidden="true">
          <path d="M4 34C22 4 36 6 38 22s18 18 30-2 24-16 24 0 14 18 28 4 20-14 34-12" />
        </svg>
      </div>
    </div>
  )
}
