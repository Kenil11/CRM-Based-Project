import { DirectionalLight, HemisphereLight, MathUtils, OrthographicCamera, PCFShadowMap, Scene, Vector3, WebGLRenderer } from 'three'
import { buildWorkspace } from './workspace-model.js'

const scales = { documents: 1.38, notes: 2.52, spreadsheets: 1.85, whiteboards: 1.65, typing: 3.2, calendar: 1.75 }

export function mountScene(canvas, ready) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' })
  if (!context) return null
  const renderer = new WebGLRenderer({ canvas, context, alpha: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  const scene = new Scene()
  const camera = new OrthographicCamera(-4.175, 4.175, 3.653125, -3.653125, 0.1, 40)
  camera.position.z = 16
  const { root, tools, accents, body } = buildWorkspace()
  const sun = new DirectionalLight(0xfff8f2, 2.85)
  sun.position.set(-4, 6, 6)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.normalBias = 0.022
  sun.shadow.bias = -0.00024
  sun.shadow.radius = 4
  const fill = new DirectionalLight(0xe4dcff, 1.13)
  fill.position.set(5, 2, 3)
  const rim = new DirectionalLight(0xffeeff, 3.7)
  rim.position.set(3, 4, -4)
  scene.add(root, sun, rim, fill, new HemisphereLight(0xfffaff, 0xb2a1ff, 1.81))

  const items = Object.entries({ body, ...tools }).map(([name, part]) => ({
    name, part, home: part.position.clone(), target: new Vector3(), scale: name === 'calendar' ? 0 : 1,
  }))
  tools.calendar.scale.setScalar(0)
  tools.calendar.visible = false
  const heights = accents.map(part => part.position.y)
  let frame = 0
  let previous = 0
  let time = 0
  let paused = false
  let visible = true
  let firstFrame = true
  let drag = null
  let yaw = 0
  let pitch = 0

  function schedule() {
    if (!frame && visible && !document.hidden) frame = requestAnimationFrame(draw)
  }

  function draw(now) {
    frame = 0
    if (!paused && now - previous < 1000 / 30 - 1) return schedule()
    const dt = Math.min(0.065, (now - previous) / 1000)
    previous = now
    if (!paused) time += dt
    const speed = paused ? 1 : 1 - Math.exp(-10 * dt)
    if (!drag) {
      yaw *= 1 - speed * 0.55
      pitch *= 1 - speed * 0.55
    }
    root.rotation.y = yaw + 0.045 * Math.sin(time * 0.78)
    root.rotation.x = pitch + 0.022 * Math.sin(time)
    // Leave room for the pencil and keycap as they swing towards the frame edge.
    root.scale.setScalar(1 - Math.min(0.19, Math.abs(yaw) * 0.39 + Math.abs(pitch) * 0.14))
    root.position.y = Math.sin(time * 1.28) * 0.068
    for (const [i, part] of accents.entries()) {
      part.position.y = heights[i] + Math.sin(time * 1.6 + i * 1.3) * 0.095
    }
    for (const { part, target, scale } of items) {
      part.position.lerp(target, speed)
      part.scale.setScalar(MathUtils.lerp(part.scale.x, scale, speed))
      part.visible = part.scale.x > 0.015
    }
    renderer.render(scene, camera)
    if (firstFrame) {
      firstFrame = false
      ready()
    }
    if (!paused) schedule()
  }

  function select(focus) {
    for (const item of items) {
      item.target.copy(item.home)
      item.scale = item.name === 'calendar' ? 0 : 1
      if (!focus) continue
      if (item.name === focus) {
        item.target.set(0, 0, 1.2)
        item.scale = scales[focus]
      } else {
        item.target.y -= 2.7
        item.scale = 0
      }
    }
    schedule()
  }

  function resize() {
    if (!canvas.clientWidth) return
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2, 1450 / canvas.clientWidth))
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    schedule()
  }

  function start(event) {
    if (paused || !event.isPrimary || event.button !== 0) return
    canvas.setPointerCapture(event.pointerId)
    drag = { x: event.clientX, y: event.clientY, yaw, pitch }
  }
  function rotate(event) {
    if (!drag || !event.isPrimary) return
    yaw = MathUtils.clamp(drag.yaw + (event.clientX - drag.x) / canvas.clientWidth * 3, -0.85, 0.8)
    pitch = MathUtils.clamp(drag.pitch + (event.clientY - drag.y) / canvas.clientHeight * 2, -0.38, 0.46)
  }
  function release() { drag = null }
  function visibility() {
    if (!visible || document.hidden) {
      cancelAnimationFrame(frame)
      frame = 0
    } else schedule()
  }
  const viewport = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    visibility()
  })
  viewport.observe(canvas)
  document.addEventListener('visibilitychange', visibility)
  canvas.addEventListener('pointerdown', start)
  canvas.addEventListener('pointermove', rotate)
  canvas.addEventListener('lostpointercapture', release)
  select(null)
  resize()

  return {
    resize,
    focus: select,
    pause(value) {
      paused = value
      release()
      if (!paused) schedule()
    },
    dispose() {
      cancelAnimationFrame(frame)
      viewport.disconnect()
      document.removeEventListener('visibilitychange', visibility)
      canvas.removeEventListener('pointerdown', start)
      canvas.removeEventListener('pointermove', rotate)
      canvas.removeEventListener('lostpointercapture', release)
      root.traverse(part => {
        if (!part.isMesh) return
        part.geometry.dispose()
        part.material.dispose()
      })
      sun.shadow.dispose()
      renderer.dispose()
    },
  }
}
