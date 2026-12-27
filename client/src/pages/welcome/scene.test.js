import { afterEach, expect, it, vi } from 'vitest'
import { Box3 } from 'three'
import { mountScene } from './scene'

const { render, dispose } = vi.hoisted(() => ({ render: vi.fn(), dispose: vi.fn() }))

// Use the actual Three scene graph and geometry. Only GPU draw calls need a browser.
vi.mock('three', async original => ({
  ...await original(),
  WebGLRenderer: class {
    shadowMap = {}
    render = render
    dispose = dispose
    setSize() {}
    setPixelRatio() {}
  },
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('keeps the poster if WebGL 2 is unavailable', () => {
  const canvas = document.createElement('canvas')
  vi.spyOn(canvas, 'getContext').mockReturnValue(null)
  expect(mountScene(canvas, vi.fn())).toBeNull()
})

it('frames all six tour objects, pauses the animation and releases the scene', () => {
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
  let draw
  vi.stubGlobal('requestAnimationFrame', callback => { draw = callback; return 1 })
  const cancel = vi.fn()
  vi.stubGlobal('cancelAnimationFrame', cancel)
  const canvas = document.createElement('canvas')
  vi.spyOn(canvas, 'getContext').mockReturnValue({})
  const ready = vi.fn()
  const control = mountScene(canvas, ready)
  control.pause(true)
  for (const tool of [null, 'documents', 'notes', 'spreadsheets', 'whiteboards', 'calendar', 'typing', null]) {
    control.focus(tool)
    const frame = draw
    draw = null
    frame(100)
    expect(draw).toBeNull()
    const [scene, camera] = render.mock.lastCall
    scene.updateMatrixWorld()
    const root = scene.children[0]
    const bounds = new Box3()
    for (const part of root.children.filter(child => child.visible)) bounds.expandByObject(part, true)
    expect(bounds.min.x).toBeGreaterThan(camera.left)
    expect(bounds.max.x).toBeLessThan(camera.right)
    expect(bounds.min.y).toBeGreaterThan(camera.bottom)
    expect(bounds.max.y).toBeLessThan(camera.top)
    expect(root.children.filter(part => part.visible && part.scale.x > 1)).toHaveLength(tool ? 1 : 0)
  }
  expect(ready).toHaveBeenCalledOnce()
  control.pause(false)
  expect(draw).toBeTypeOf('function')
  control.dispose()
  expect(cancel).toHaveBeenCalled()
  expect(dispose).toHaveBeenCalledOnce()
})
