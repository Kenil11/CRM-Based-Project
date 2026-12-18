import { forwardRef, memo, useEffect, useImperativeHandle, useRef } from 'react'
import { cn } from '../../../lib/utils'
import { keyIndex, keys } from './layout'
import { useScene } from './useScene'
import './scenes.css'

export interface KeyboardHandle {
  press: (codeOrKey: string) => void
}

export const KeyboardScene = memo(forwardRef<KeyboardHandle, { className?: string }>(function KeyboardScene({ className }, ref) {
  const { canvas, renderer, webgl } = useScene('keyboard')
  const keycaps = useRef<Array<SVGGElement | null>>([])
  const timers = useRef(new Map<number, number>())

  useImperativeHandle(ref, () => ({
    press(code) {
      const index = keyIndex(code)
      if (index === undefined) return
      const key = keycaps.current[index]
      if (!key) return
      key.dataset.pressed = 'true'
      renderer.current?.press(index)
      window.clearTimeout(timers.current.get(index))
      timers.current.set(index, window.setTimeout(() => {
        delete key.dataset.pressed
        timers.current.delete(index)
      }, 90))
    },
  }), [renderer])

  useEffect(() => {
    const active = timers.current
    return () => {
      active.forEach(timer => window.clearTimeout(timer))
      active.clear()
    }
  }, [])

  return (
    <div className={cn('ns-keyboard relative w-full select-none pointer-events-none', className)}
      data-scene="keyboard" data-renderer={webgl ? 'webgl' : '2d'} aria-hidden="true">
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 340 114">
        <g transform="matrix(1 .052 -.16 .68 28 18)">
          {!webgl && <>
            <rect x="-4" y="1" width="310" height="110" rx="8" fill="hsl(var(--muted))" />
            <rect x="-5" y="-5" width="310" height="110" rx="8" fill="hsl(var(--line))" />
          </>}
          {keys.map(({ code, x, y, width, label, tone }, index) => (
            <g key={code} ref={node => { keycaps.current[index] = node }} data-code={code}
              data-tone={tone} transform={`translate(${x - 1.14} ${y - 7.2})`}>
              {!webgl && <rect x="0.72" y="4.5" width={width} height="18" rx="3" fill="hsl(var(--muted) / .5)" />}
              <g className="ns-keytop">
                {!webgl && <rect width={width} height="18" rx="3" />}
                <text x={width / 2} y="9.8" textAnchor="middle" dominantBaseline="central"
                  fontSize={code === 'Space' ? 14 : 10.5} fontWeight="650">{label}</text>
              </g>
            </g>
          ))}
        </g>
      </svg>
    </div>
  )
}))
