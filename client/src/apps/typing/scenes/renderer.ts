import { buildMesh } from './mesh'
import { createProgram } from './shader'

export interface SceneRenderer {
  press: (index: number) => void
  move: (styles: string, progress: number[]) => void
  dispose: () => void
}

export function createRenderer(canvas: HTMLCanvasElement, scene: 'keyboard' | 'track',
  fallback: () => void): SceneRenderer | null {
  const gl = canvas.getContext('webgl2', {
    alpha: true, antialias: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true,
  })
  if (!gl) return null
  const program = createProgram(gl)
  if (!program) return null
  const buffer = gl.createBuffer()
  if (!buffer) {
    gl.deleteProgram(program)
    return null
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.enable(gl.DEPTH_TEST)
  const stride = 8 * Float32Array.BYTES_PER_ELEMENT
  let offset = 0
  for (const [attribute, size] of [3, 3, 1, 1].entries()) {
    gl.enableVertexAttribArray(attribute)
    gl.vertexAttribPointer(attribute, size, gl.FLOAT, false, stride, offset)
    offset += size * Float32Array.BYTES_PER_ELEMENT
  }
  const keyboard = scene === 'keyboard'
  const motionUniform = gl.getUniformLocation(program, 'motion[0]')
  const extentUniform = gl.getUniformLocation(program, 'extent')
  const accentUniform = gl.getUniformLocation(program, 'accent')
  gl.uniform1i(gl.getUniformLocation(program, 'keyboard'), keyboard ? 1 : 0)

  const motion = new Float32Array(64)
  const pressed = new Map<number, number>()
  const from = new Float32Array(8)
  let targets: number[] = []
  let movedAt = 0
  let styles = ''
  let rebuild = true
  let count = 0
  let request = 0
  let previous = 0
  let slowFrames = 0

  // A single static mesh and one draw call. Only a small uniform changes on input.
  const resize = () => {
    const width = Math.max(canvas.clientWidth, 32)
    const height = Math.max(canvas.clientHeight, 1)
    const dpr = Math.min(2, window.devicePixelRatio || 1, 2048 / width, 1024 / height)
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform2f(extentUniform, keyboard ? 340 : width, keyboard ? 114 : height)
    const { vertices, accent } = buildMesh(keyboard, width, styles)
    count = vertices.length / 8
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW)
    gl.uniform3fv(accentUniform, accent)
    rebuild = false
  }

  const schedule = () => {
    if (!request) request = requestAnimationFrame(render)
  }
  const refresh = () => {
    rebuild = true
    schedule()
  }

  const render = (now: number) => {
    request = 0
    if (previous && now - previous > 21 && !document.hidden) slowFrames++
    else slowFrames = 0
    if (slowFrames >= 3 || gl.isContextLost()) return fallback()
    if (rebuild) resize()
    let active = false
    if (keyboard) {
      for (const [index, time] of pressed) {
        const age = Math.max(0, now - time)
        motion[index] = Math.max(0, Math.min(1, age / 32, (155 - age) / 65))
        if (age >= 155) pressed.delete(index)
      }
      active = pressed.size > 0
    } else if (targets.length) {
      const remaining = Math.max(0, Math.min(1, 1 - (now - movedAt) / 140)) ** 3
      targets.forEach((target, i) => { motion[i] = target + (from[i] - target) * remaining })
      active = remaining > 0
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.uniform1fv(motionUniform, motion)
    gl.drawArrays(gl.TRIANGLES, 0, count)
    previous = active ? now : 0
    if (active) schedule()
  }

  const size = new ResizeObserver(refresh)
  const theme = new MutationObserver(refresh)
  size.observe(canvas)
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  schedule()

  return {
    press(index) {
      pressed.set(index, performance.now())
      schedule()
    },
    move(nextStyles, progress) {
      const rosterChanged = nextStyles !== styles
      if (!rosterChanged && progress.every((value, i) => targets[i] === value)) return
      if (rosterChanged) {
        styles = nextStyles
        rebuild = true
        motion.set(progress)
      }
      from.set(motion.subarray(0, 8))
      targets = progress
      movedAt = performance.now()
      schedule()
    },
    dispose() {
      size.disconnect()
      theme.disconnect()
      cancelAnimationFrame(request)
      gl.deleteBuffer(buffer)
      gl.useProgram(null)
      gl.deleteProgram(program)
    },
  }
}
