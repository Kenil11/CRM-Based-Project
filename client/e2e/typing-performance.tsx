// Vite-only test fixture. Never creates attempts or sends scores to the API.
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { TypingSurface } from '../src/apps/typing/TypingSurface'
import { defaultSettings } from '../src/apps/typing/types'
import { KeyboardScene, RaceTrack, type KeyboardHandle } from '../src/apps/typing/scenes'
import '../src/styles.css'
import '../src/apps/typing/typing.css'

const target = 'a calm morning brings a clear sky and fresh air '.repeat(100).trim()
const duration = 5000
const keysPerSecond = 20
const modes = ['Baseline', 'Keyboard', 'Race'] as const
type Mode = typeof modes[number]

function testLanes(progress: number) {
  return Array.from({ length: 8 }, (_, i) => ({
    id: String(i), name: 'Racer ' + (i + 1), rank: i + 1,
    wpm: 120 - i * 8, progress: progress * (1 - i / 16),
  }))
}

function Sample({ mode, done }: { mode: Mode; done: (result: string) => void }) {
  const keyboard = useRef<KeyboardHandle>(null)
  const container = useRef<HTMLDivElement>(null)
  const [lanes, setLanes] = useState(() => testLanes(0))

  useEffect(() => {
    const input = container.current!.querySelector('textarea')!
    let frame = 0
    let start = 0
    let previous = 0
    let position = 0
    const intervals: number[] = []
    const costs: number[] = []
    const warmup = performance.now() + 850
    const tick = (now: number) => {
      if (now < warmup) {
        frame = requestAnimationFrame(tick)
        return
      }
      if (!start) start = now
      if (previous) intervals.push(now - previous)
      previous = now
      const elapsed = now - start
      while (position < Math.floor(Math.min(duration, elapsed) * keysPerSecond / 1000)) {
        const before = performance.now()
        const key = target[position++]
        input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
        if (mode === 'Race' && position % 2 === 0) setLanes(testLanes(elapsed / duration))
        costs.push(performance.now() - before)
      }
      if (elapsed < duration) {
        frame = requestAnimationFrame(tick)
        return
      }
      const scene = container.current?.querySelector('[data-renderer]')?.getAttribute('data-renderer') ?? 'none'
      const fps = (1000 * intervals.length / elapsed).toFixed(2)
      const p95 = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length * 0.95)].toFixed(2)
      const matched = container.current!.querySelectorAll('[data-state="correct"]').length
      const expected = target.slice(0, position).replaceAll(' ', '').length
      done([
        mode, scene, fps + ' fps', 'p95 frame ' + p95(intervals) + ' ms',
        'p95 input ' + p95(costs) + ' ms', 'frames over 25 ms ' + intervals.filter(n => n > 25).length,
        matched + ' of ' + expected + ' letters across ' + position + ' keys',
      ].join(' · '))
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [mode, done])

  return <div ref={container} data-typing-test="" className="my-6">
    <TypingSurface text={target} settings={defaultSettings} keyboard={keyboard} />
    {mode === 'Keyboard' && <KeyboardScene ref={keyboard} className="max-w-sm" />}
    {mode === 'Race' && <RaceTrack lanes={lanes} selfId="0" />}
  </div>
}

function Benchmark() {
  const [results, setResults] = useState<string[]>([])
  const [run, setRun] = useState(0)
  const [done] = useState(() => (summary: string) => setResults(old => [...old, summary]))
  const mode = modes[results.length]
  return <article className="mx-auto max-w-5xl p-7">
    <h1 className="text-2xl font-semibold">Typing Test · Frame timing</h1>
    <p>Each scene runs for five seconds at 20 keys per second. Keep this page in the foreground.</p>
    <ol className="my-4">{results.map(line => <li key={line}>{line}</li>)}</ol>
    {!mode || !run ? <button className="rounded-lg bg-brand px-4 py-2 text-brand-contrast"
      onClick={() => { setRun(value => value + 1); setResults([]) }}>Run benchmark</button>
      : <><p>Measuring {mode}</p><Sample key={run + mode} mode={mode} done={done} /></>}
  </article>
}

createRoot(document.getElementById('root')!).render(<Benchmark />)
