import { useEffect, useRef, type ReactNode } from 'react'
import { Award } from 'lucide-react'
import { Badge, Card } from '../../components/ui'
import type { Metrics } from './types'

function SpeedChart({ values }: { values: number[] }) {
  const ceiling = Math.max(20, Math.ceil(Math.max(...values) / 20) * 20)
  const points = values.map((v, i) => (values.length === 1 ? 300 : i / (values.length - 1) * 600) + ',' + (120 - v / ceiling * 120))
  return (
    <figure className="my-6">
      <figcaption className="mb-3 text-sm font-semibold">WPM per second</figcaption>
      <div className="grid grid-cols-[auto_1fr] gap-x-3 text-xs tabular-nums text-muted">
        <div className="flex flex-col justify-between text-right"><span>{ceiling}</span><span>{ceiling / 2}</span><span>0</span></div>
        <svg role="img" aria-label="Typing speed by second" className="h-36 w-full overflow-visible" viewBox="0 -5 600 130" preserveAspectRatio="none">
          <title>Correct keystrokes per second in WPM</title>
          {[0, 60, 120].map(y => <line key={y} x2="600" y1={y} y2={y} stroke="hsl(var(--line))" />)}
          {points.length === 1
            ? <circle cx="300" cy={120 - values[0] / ceiling * 120} r="4" fill="hsl(var(--brand))" />
            : <polyline points={points.join(' ')} fill="none" stroke="hsl(var(--brand))" strokeWidth="2.5"
              strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
        </svg>
        <div className="col-start-2 mt-2 flex justify-between"><span>1s</span>{values.length > 1 && <span>{values.length}s</span>}</div>
      </div>
      <details className="mt-3 text-xs text-muted">
        <summary className="cursor-pointer">Per-second values</summary>
        <p className="mt-2 max-h-32 overflow-y-auto leading-6">{values.map((v, i) => (i + 1) + 's · ' + v + ' WPM').join(' / ')}</p>
      </details>
    </figure>
  )
}

export function Results({ metrics: m, best, children }: { metrics: Metrics; best?: boolean; children?: ReactNode }) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => { title.current?.focus({ preventScroll: true }) }, [])
  const fields = [
    ['Raw WPM', Math.round(m.rawWpm)], ['Accuracy', m.accuracy.toFixed(1) + '%'],
    ['Consistency', m.consistency.toFixed(1) + '%'], ['Time', (m.elapsedMs / 1000).toFixed(1) + 's'],
    ['Correct', m.correct], ['Incorrect', m.incorrect], ['Extra', m.extra], ['Missed', m.missed],
  ]
  return (
    <Card className="p-5 sm:p-7">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold" ref={title} tabIndex={-1}>Results</h2>
        {best && <Badge tone="brand" className="typing-accent gap-1"><Award size={14} />Personal best</Badge>}
      </div>
      <div className="flex flex-wrap items-center gap-6 tabular-nums">
        <div className="flex items-baseline gap-2">
          <strong className="typing-accent text-5xl font-semibold tracking-tight">{Math.round(m.wpm)}</strong>
          <span className="text-sm text-muted">WPM</span>
        </div>
        <dl className="grid flex-1 basis-72 grid-cols-[repeat(auto-fit,minmax(min(100%,6rem),1fr))] gap-4">
          {fields.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <SpeedChart values={m.graph} />
      {children}
    </Card>
  )
}
