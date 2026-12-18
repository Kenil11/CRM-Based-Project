import { useEffect } from 'react'
import { cn } from '../../../lib/utils'
import { useScene } from './useScene'
import './scenes.css'

export interface RaceLane {
  id: string
  name: string
  progress: number
  wpm: number
  rank: number
  connected?: boolean
}

interface TrackProps {
  lanes: readonly RaceLane[]
  selfId?: string
  className?: string
}

function fraction(value: number) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
}

export function RaceTrack({ lanes, selfId, className }: TrackProps) {
  const styles = lanes.map(lane => lane.connected === false ? '-' : lane.id === selfId ? '*' : '.').join('')
  const { canvas, renderer, webgl } = useScene('track')
  useEffect(() => {
    renderer.current?.move(styles, lanes.map(lane => fraction(lane.progress)))
  }, [renderer, webgl, lanes, styles])

  return (
    <div className={cn('ns-track relative text-xs tabular-nums', className)}
      data-scene="track" data-renderer={webgl ? 'webgl' : '2d'}>
      <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute top-0 h-full" />
      <ol aria-label="Race progress">
        {lanes.map(lane => {
          const percent = Math.round(100 * fraction(lane.progress))
          const connected = lane.connected !== false
          return (
            <li key={lane.id} className={cn('grid items-center', lane.id === selfId && 'font-semibold typing-accent')}>
              <div className="flex min-w-0 items-center gap-1.5 pr-2">
                <span>#{lane.rank}</span>
                <span className="min-w-0 truncate" title={lane.name}>
                  {lane.name}{lane.id === selfId && <span className="sr-only"> (you)</span>}
                  {!connected && <span className="block truncate text-[10px] text-muted">Offline</span>}
                </span>
              </div>
              <div role="progressbar" aria-label={`${lane.name} progress`} aria-valuenow={percent}
                aria-valuemin={0} aria-valuemax={100} className="px-3">
                {!webgl && <div className="ns-track-base">
                  <div className={cn('ns-track-fill', !connected && 'opacity-40')}
                    style={{ width: `${percent}%` }} />
                </div>}
              </div>
              <span className="text-right">
                {Math.round(lane.wpm)} <span className="text-[10px] text-muted">WPM</span>
                <span className="block text-[10px] font-normal text-muted" aria-hidden="true">{percent}%</span>
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
