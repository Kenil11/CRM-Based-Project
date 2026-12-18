import { keys } from './layout'

type RGB = [number, number, number]
type Point = [number, number, number]

// Read the existing theme's HSL triplets only when creating geometry or switching themes.
function palette() {
  const css = getComputedStyle(document.documentElement)
  function token(name: string): RGB {
    const [h, s, l] = css.getPropertyValue('--' + name).trim().split(/\s+/).map(value => parseFloat(value))
    const lightness = l / 100
    const amplitude = s / 100 * Math.min(lightness, 1 - lightness)
    const channel = (n: number) => {
      const k = (n + h / 30) % 12
      return lightness - amplitude * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    }
    return [channel(0), channel(8), channel(4)]
  }
  return {
    normal: token('panel'), function: token('brand-soft'), accent: token('brand'),
    line: token('line'), ink: token('ink'), muted: token('muted'), contrast: token('brand-contrast'),
  }
}

class Mesh {
  vertices: number[] = []

  // Extrude a rounded rectangle. The tilted side normals catch light from the upper left.
  block(x: number, y: number, width: number, height: number, z: number, depth: number,
    face: RGB, radius = 0, slot = -1) {
    const edge: Point[] = []
    const steps = radius ? 3 : 0
    for (let corner = 0; corner < 4; corner++) {
      const cx = x + (corner === 0 || corner === 3 ? radius : width - radius)
      const cy = y + (corner < 2 ? radius : height - radius)
      for (let i = 0; i <= steps; i++) {
        const angle = Math.PI / 2 * (corner + 2 + i / (steps || 1))
        edge.push([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle), z])
      }
    }

    const vertex = (p: Point, light: number) => this.vertices.push(...p, ...face, slot, light)
    const center: Point = [x + width / 2, y + height / 2, z]
    for (let i = 0; i < edge.length; i++) {
      const a = edge[i]
      const b = edge[(i + 1) % edge.length]
      vertex(center, 1.04)
      vertex(a, .96)
      vertex(b, .96)
      const lowA: Point = [a[0], a[1], z - depth]
      const lowB: Point = [b[0], b[1], z - depth]
      const shade = .73 - .09 * Math.sin(Math.atan2(b[1] - a[1], b[0] - a[0]) + 1.2)
      vertex(a, shade)
      vertex(lowA, shade - .11)
      vertex(b, shade)
      vertex(b, shade)
      vertex(lowA, shade - .11)
      vertex(lowB, shade - .11)
    }
  }
}

type Palette = ReturnType<typeof palette>

function keyboardMesh(mesh: Mesh, colors: Palette) {
  mesh.block(-5, -5, 310, 110, 0, 6, colors.line, 8)
  keys.forEach(({ x, y, width, tone }, index) => {
    mesh.block(x, y, width, 18, 6, 6, colors[tone], 3, index)
  })
}

function trackMesh(mesh: Mesh, colors: Palette, width: number, styles: string) {
  // Each tiny open-wheel car is a rigid collection of parts sharing one motion slot.
  for (const [lane, style] of [...styles].entries()) {
    const y = lane * 42 + 23
    const paint = style === '*' ? colors.accent : style === '-' ? colors.muted : colors.ink
    mesh.block(1, y - 11, width - 3, 22, 0, 3, colors.line, 5)
    for (let x = 12; x < width - 25; x += 20) {
      mesh.block(x, y - 1, 9, 2, .3, .1, colors.normal)
    }
    for (let i = 0; i < 5; i++) {
      mesh.block(width - 12 + i % 2 * 4, y - 10 + i * 4, 4, 4, .4, .2, colors.muted)
    }
    for (const x of [3, 16]) {
      for (const side of [-7, 4]) mesh.block(x, y + side, 5, 3, 3, 2.7, colors.muted, 1, lane)
    }
    mesh.block(2, y - 5, 13, 10, 5, 4, paint, 2, lane)
    mesh.block(12, y - 2.5, 10, 5, 4, 3, paint, 1, lane)
    mesh.block(19, y - 5.5, 3, 11, 3.5, 2, paint, 1, lane)
    mesh.block(1, y - 7, 3, 14, 7, 4, paint, 1, lane)
    mesh.block(8, y - 2.5, 5, 5, 7, 2, style === '*' ? colors.contrast : colors.normal, 2, lane)
  }
}

export function buildMesh(keyboard: boolean, width: number, styles: string) {
  const colors = palette()
  const mesh = new Mesh()
  if (keyboard) keyboardMesh(mesh, colors)
  else trackMesh(mesh, colors, width, styles)
  return { vertices: new Float32Array(mesh.vertices), accent: colors.accent }
}
