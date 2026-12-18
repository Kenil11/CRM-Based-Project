import { createRef } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { KeyboardScene, RaceTrack, type KeyboardHandle } from './scenes'

afterEach(() => vi.restoreAllMocks())

it('AC-15 falls back without WebGL and responds to real keyboard codes', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  const keyboard = createRef<KeyboardHandle>()
  const { container } = render(<KeyboardScene ref={keyboard} />)
  const key = () => container.querySelector('[data-code="KeyA"]')
  await waitFor(() => expect(key()).toBeTruthy())
  expect(container.querySelector('[data-scene="keyboard"]')?.getAttribute('data-renderer')).toBe('2d')
  act(() => keyboard.current?.press('KeyA'))
  expect(key()?.getAttribute('data-pressed')).toBe('true')
  await waitFor(() => expect(key()?.getAttribute('data-pressed')).not.toBe('true'))
})

it('AC-15 AC-16 keeps current race values accessible without loading WebGL in reduced motion', () => {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  vi.stubGlobal('WebGL2RenderingContext', class {})
  vi.mocked(window.matchMedia).mockReturnValueOnce({ ...motion, matches: true } as MediaQueryList)
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  const racer = { id: 'runner', name: 'Pat', progress: 0.25, rank: 1, wpm: 60 }
  const { container, rerender } = render(<RaceTrack lanes={[racer]} selfId={racer.id} />)
  const progress = () => screen.getByRole('progressbar').getAttribute('aria-valuenow')
  expect(progress()).toBe('25')
  expect(container.textContent).toContain('Pat')
  expect(container.textContent).toContain('60')
  rerender(<RaceTrack lanes={[{ ...racer, progress: 0.75, wpm: 80, connected: false }]} />)
  expect(progress()).toBe('75')
  expect(container.textContent).toContain('80')
  expect(container.querySelector('[data-scene="track"]')?.getAttribute('data-renderer')).toBe('2d')
  expect(context).not.toHaveBeenCalled()
})

it('AC-15 disposes of the renderer after context loss and keeps the 2D keyboard usable', async () => {
  vi.stubGlobal('WebGL2RenderingContext', class {})
  const renderer = await import('./scenes/renderer')
  const press = vi.fn()
  const dispose = vi.fn()
  vi.spyOn(renderer, 'createRenderer').mockReturnValue({ press, move: vi.fn(), dispose })
  const keyboard = createRef<KeyboardHandle>()
  const { container } = render(<KeyboardScene ref={keyboard} />)
  const mode = () => container.querySelector('[data-scene="keyboard"]')?.getAttribute('data-renderer')
  await waitFor(() => expect(mode()).toBe('webgl'))
  act(() => keyboard.current?.press('KeyZ'))
  expect(press).toHaveBeenCalledTimes(1)
  act(() => { container.querySelector('canvas')!.dispatchEvent(new Event('webglcontextlost')) })
  expect(dispose).toHaveBeenCalledTimes(1)
  expect(mode()).toBe('2d')
  act(() => keyboard.current?.press('KeyA'))
  expect(container.querySelector('[data-code="KeyA"]')?.getAttribute('data-pressed')).toBe('true')
  expect(press).toHaveBeenCalledTimes(1)
})
