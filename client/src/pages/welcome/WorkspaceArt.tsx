import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import type { WorkspaceScene } from './scene'
import poster from './workspace.png'

export function WorkspaceArt({ focus = null }: { focus?: string | null }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<WorkspaceScene | null>(null)
  const [ready, setReady] = useState(false)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    const element = canvas.current
    if (!element || !window.WebGL2RenderingContext) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let generation = 0
    function stop() {
      generation++
      scene.current?.dispose()
      scene.current = null
      setReady(false)
    }
    function sync() {
      if (!element || reduced.matches || !element.clientWidth) return stop()
      if (scene.current) return scene.current.resize()
      const attempt = ++generation
      void import('./scene').then(({ mountScene }) => {
        if (generation === attempt) scene.current = mountScene(element, () => setReady(true))
      }).catch(() => { if (generation === attempt) stop() })
    }
    // A hidden auth panel on a phone shouldn't load Three.js or allocate a context.
    const size = new ResizeObserver(sync)
    size.observe(element)
    element.addEventListener('webglcontextlost', stop)
    element.addEventListener('webglcontextrestored', sync)
    reduced.addEventListener('change', sync)
    return () => {
      size.disconnect()
      element.removeEventListener('webglcontextlost', stop)
      element.removeEventListener('webglcontextrestored', sync)
      reduced.removeEventListener('change', sync)
      stop()
    }
  }, [])

  useEffect(() => {
    if (ready) scene.current?.focus(focus)
  }, [ready, focus])
  useEffect(() => {
    if (ready) scene.current?.pause(paused)
  }, [ready, paused])

  return <div className="ns-art" data-live={ready} data-paused={paused}>
    <img src={poster} alt="" draggable={false} width="1280" height="1120" />
    <canvas ref={canvas} aria-hidden="true" />
    {ready && <button type="button" className="ns-motion" aria-label={paused ? 'Play animation' : 'Pause animation'}
      onClick={() => setPaused(!paused)}>
      {paused ? <Play size={15} fill="currentColor" /> : <Pause size={15} fill="currentColor" />}
    </button>}
  </div>
}
