import { useEffect, useRef, useState } from 'react'
import type { SceneRenderer } from './renderer'

export function useScene(scene: 'keyboard' | 'track') {
  const canvas = useRef<HTMLCanvasElement>(null)
  const renderer = useRef<SceneRenderer | null>(null)
  const [webgl, setWebgl] = useState(false)

  useEffect(() => {
    const element = canvas.current
    if (!element || !window.WebGL2RenderingContext) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let generation = 0
    let cancelLoad: (() => void) | undefined

    function dispose() {
      generation++
      cancelLoad?.()
      renderer.current?.dispose()
      renderer.current = null
    }

    function fallback() {
      dispose()
      setWebgl(false)
    }

    function initialize() {
      fallback()
      if (reduced.matches || !element) return
      const version = generation
      const start = () => {
        void import('./renderer').then(({ createRenderer }) => {
          if (generation !== version) return
          renderer.current = createRenderer(element, scene, fallback)
          setWebgl(Boolean(renderer.current))
        }).catch(() => {
          if (generation === version) fallback()
        })
      }
      if (typeof window.requestIdleCallback === 'function') {
        const id = window.requestIdleCallback(start, { timeout: 1000 })
        cancelLoad = () => window.cancelIdleCallback(id)
      } else {
        const id = window.setTimeout(start, 60)
        cancelLoad = () => window.clearTimeout(id)
      }
    }

    element.addEventListener('webglcontextlost', fallback)
    reduced.addEventListener('change', initialize)
    initialize()
    return () => {
      element.removeEventListener('webglcontextlost', fallback)
      reduced.removeEventListener('change', initialize)
      dispose()
    }
  }, [scene])

  return { canvas, renderer, webgl }
}
