import {
  CatmullRomCurve3, Color, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute,
  Group, Mesh, MeshStandardMaterial, Shape, SphereGeometry, TubeGeometry, Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

function place(parent, item, x = 0, y = 0, z = 0) {
  parent.add(item)
  item.position.set(x, y, z)
  return item
}

// Interpolate in linear space so even the bevels pick up the surface gradient.
function mesh(parent, geometry, finish, x, y, z, roughness = 0.38) {
  const gradient = Array.isArray(finish)
  if (gradient) {
    const bottom = new Color(finish[0])
    const top = new Color(finish[1])
    const { position } = geometry.attributes
    const colors = []
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox
    for (let i = 0; i < position.count; i++) {
      const up = (position.getY(i) - min.y) / (max.y - min.y)
      const left = (max.x - position.getX(i)) / (max.x - min.x)
      colors.push(...bottom.clone().lerp(top, up * 0.78 + left * 0.22).toArray())
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  }
  const material = new MeshStandardMaterial({ color: gradient ? 0xffffff : finish, vertexColors: gradient, roughness })
  const part = place(parent, new Mesh(geometry, material), x, y, z)
  part.castShadow = part.receiveShadow = true
  return part
}

function relief(parent, shape, depth, bevel, color, x, y, z) {
  const geometry = new ExtrudeGeometry(shape, {
    depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 5, curveSegments: 12,
  })
  geometry.translate(0, 0, -depth / 2)
  return mesh(parent, geometry, color, x, y, z)
}

function tile(parent, width, height, radius, color, x, y, z, depth = 0.025, bevel = 0.012) {
  const a = width / 2 - bevel
  const b = height / 2 - bevel
  const r = Math.min(radius, a, b)
  const path = new Shape()
  path.moveTo(-a + r, -b)
  path.lineTo(a - r, -b)
  path.quadraticCurveTo(a, -b, a, -b + r)
  path.lineTo(a, b - r)
  path.quadraticCurveTo(a, b, a - r, b)
  path.lineTo(-a + r, b)
  path.quadraticCurveTo(-a, b, -a, b - r)
  path.lineTo(-a, -b + r)
  path.quadraticCurveTo(-a, -b, -a + r, -b)
  return relief(parent, path, depth, bevel, color, x, y, z)
}

function stroke(parent, points, thickness, color, x, y, z) {
  const curve = new CatmullRomCurve3(points.map(([u, v, w = 0]) => new Vector3(u, v, w)))
  const line = place(parent, new Group(), x, y, z)
  mesh(line, new TubeGeometry(curve, 80, thickness, 12), color)
  for (const end of [curve.getPoint(0), curve.getPoint(1)]) {
    mesh(line, new SphereGeometry(thickness, 12, 8), color, end.x, end.y, end.z)
  }
  return line
}

function spark(parent, size, x, y, z) {
  const shape = new Shape()
  shape.moveTo(0, 0.88)
  shape.quadraticCurveTo(0.13, 0.15, 0.76, 0)
  shape.quadraticCurveTo(0.13, -0.15, 0, -0.88)
  shape.quadraticCurveTo(-0.13, -0.15, -0.76, 0)
  shape.quadraticCurveTo(-0.13, 0.15, 0, 0.88)
  const star = relief(parent, shape, 0.1, 0.12, ['#ff8708', '#ffe552'], x, y, z)
  star.scale.setScalar(size)
  star.rotation.set(0.12, -0.35, 0.2)
  return star
}

function folder(parent) {
  const body = place(parent, new Group(), 0.06, -0.02, 0)
  body.rotation.set(0.24, -0.36, -0.105, 'ZXY')
  const back = new Shape()
  back.moveTo(-2.53, -1.78)
  back.lineTo(-2.53, 1.03)
  back.quadraticCurveTo(-2.53, 1.39, -2.16, 1.39)
  back.lineTo(-1.14, 1.39)
  back.bezierCurveTo(-0.87, 1.39, -0.83, 1.01, -0.56, 1.01)
  back.lineTo(2.17, 1.01)
  back.quadraticCurveTo(2.53, 1.01, 2.53, 0.65)
  back.lineTo(2.53, -1.78)
  back.quadraticCurveTo(2.53, -2.17, 2.14, -2.17)
  back.lineTo(-2.14, -2.17)
  back.quadraticCurveTo(-2.53, -2.17, -2.53, -1.78)
  relief(body, back, 0.13, 0.075, ['#33229d', '#9982ff'], 0, 0, -0.48)
  mesh(body, new RoundedBoxGeometry(4.83, 0.23, 0.99, 4, 0.115), '#4b2cd1', 0, -2.11, -0.02)
  for (let i = 0; i < 3; i++) {
    const page = tile(body, 4.85, 2.79, 0.2, ['#b6acf0', '#faf7ff'], 0, -0.59, -0.326 + i * 0.172, 0.09, 0.035)
    page.rotation.x = i * 0.06
  }

  const front = place(body, new Group(), 0, -0.8, 0.69)
  front.rotation.x = 0.22
  const cover = new Shape()
  cover.moveTo(-2.55, -1.03)
  cover.lineTo(-2.55, 1.22)
  cover.quadraticCurveTo(-2.55, 1.6, -2.14, 1.6)
  cover.lineTo(-0.99, 1.6)
  cover.bezierCurveTo(-0.64, 1.6, -0.67, 1.26, -0.32, 1.26)
  cover.lineTo(2.15, 1.26)
  cover.quadraticCurveTo(2.55, 1.26, 2.55, 0.87)
  cover.lineTo(2.55, -1.03)
  cover.quadraticCurveTo(2.55, -1.43, 2.14, -1.43)
  cover.lineTo(-2.14, -1.43)
  cover.quadraticCurveTo(-2.55, -1.43, -2.55, -1.03)
  relief(front, cover, 0.095, 0.095, ['#3616da', '#b19afa'], 0, 0, 0)

  // The same eight-point compass rose as the Northstar wordmark.
  const mark = new Shape()
  for (let i = 0; i < 16; i++) {
    const angle = i * Math.PI / 8
    const radius = i % 2 ? 0.247 : i % 4 ? 0.46 : 0.68
    mark[i ? 'lineTo' : 'moveTo'](radius * Math.cos(angle), radius * Math.sin(angle))
  }
  mark.closePath()
  relief(front, mark, 0.038, 0.016, ['#eee8ff', '#ffffff'], 0, -0.08, 0.166)
  return body
}

function documentSheet(parent) {
  const paper = place(parent, new Group(), -0.48, 1.21, 0.015)
  paper.rotation.set(-0.07, 0, 0.26)
  tile(paper, 2.92, 3.6, 0.22, ['#c6c4e7', '#ffffff'], 0, 0, 0, 0.064, 0.046)
  tile(paper, 0.68, 0.69, 0.14, ['#3770ed', '#78c0ff'], -0.82, 1.17, 0.1, 0.045, 0.025)
  for (let i = 0; i < 3; i++) {
    tile(paper, i === 2 ? 0.22 : 0.36, 0.046, 0.02, '#ffffff', -0.82 - (i === 2 ? 0.07 : 0), 1.28 - i * 0.11, 0.157, 0.01, 0.006)
  }
  tile(paper, 1.35, 0.154, 0.07, '#697498', 0.41, 1.26, 0.08)
  tile(paper, 0.9, 0.11, 0.05, '#b7c3df', 0.185, 1, 0.08)
  for (let i = 0; i < 6; i++) {
    const width = [2.25, 1.9, 2.25, 1.54, 2.25, 1.18][i]
    tile(paper, width, 0.114, 0.055, '#b3bbd9', -1.15 + width / 2, 0.46 - i * 0.31, 0.08)
  }
  return paper
}

function spreadsheet(parent) {
  const sheet = place(parent, new Group(), 1.24, 1.18, 0.54)
  sheet.rotation.set(0.045, -0.09, -0.16)
  tile(sheet, 2.1, 2.52, 0.21, ['#9ae5c8', '#e1ffed'], 0, 0, 0, 0.085, 0.05)
  for (const [i, height] of [0.47, 0.89, 0.68, 1.16].entries()) {
    tile(sheet, 0.249, height, 0.07, ['#16a888', '#49db9b'], -0.59 + i * 0.39, 0.36 - (1.16 - height) / 2, 0.128, 0.065, 0.035)
  }
  for (let i = 0; i < 3; i++) {
    tile(sheet, 1.48, 0.073, 0.03, '#62caa7', 0, -0.42 - i * 0.23, 0.1)
  }
  return sheet
}

function sticky(parent) {
  const note = place(parent, new Group(), -2.68, 0.89, 1.16)
  note.rotation.set(-0.1, 0.31, 0.23)
  const path = new Shape()
  path.moveTo(-0.78, -0.59)
  path.lineTo(-0.78, 0.61)
  path.quadraticCurveTo(-0.78, 0.77, -0.61, 0.77)
  path.lineTo(0.61, 0.77)
  path.quadraticCurveTo(0.78, 0.77, 0.78, 0.61)
  path.lineTo(0.78, -0.3)
  path.lineTo(0.31, -0.77)
  path.lineTo(-0.61, -0.77)
  path.quadraticCurveTo(-0.78, -0.77, -0.78, -0.59)
  relief(note, path, 0.07, 0.035, ['#ffae21', '#fff487'], 0, 0, 0)
  const fold = new Shape()
  fold.moveTo(0.32, -0.745)
  fold.lineTo(0.32, -0.46)
  fold.quadraticCurveTo(0.32, -0.32, 0.46, -0.32)
  fold.lineTo(0.744, -0.32)
  fold.closePath()
  relief(note, fold, 0.025, 0.03, '#fff6ac', 0, 0, 0.09)
  stroke(note, [[-0.39, 0.045], [-0.235, -0.1], [-0.12, -0.235], [0.035, -0.05], [0.39, 0.32]], 0.074, '#492d30', 0, 0, 0.08)
  return note
}

function pencil(parent) {
  const body = place(parent, new Group(), 2.85, 0.185, 2.54)
  body.rotation.set(0.11, -0.21, -0.51)
  const section = (top, base, length, y, color, sides = 48) =>
    mesh(body, new CylinderGeometry(top, base, length, sides), color, 0, y, 0, 0.3)
  section(0.22, 0.22, 2.25, -0.005, '#ff9c1a', 8)
  section(0.22, 0.06, 0.487, -1.37, '#ffdaad', 8)
  section(0.062, 0.015, 0.177, -1.694, '#302241', 12)
  section(0.225, 0.225, 0.333, 1.268, '#bbb9dc')
  for (const y of [1.124, 1.207, 1.417]) section(0.234, 0.234, 0.04, y, '#f5f6ff')
  section(0.209, 0.209, 0.215, 1.55, '#ff7595')
  mesh(body, new SphereGeometry(0.209, 32, 24), '#ff7595', 0, 1.645, 0).scale.y = 0.58
  return body
}

function keycap(parent) {
  const key = place(parent, new Group(), 1.59, -2.15, 1.55)
  key.rotation.set(0.54, -0.28, -0.24)
  mesh(key, new RoundedBoxGeometry(1.16, 1.14, 0.54, 5, 0.16), ['#9a8ae5', '#f2edff'])
  tile(key, 0.948, 0.93, 0.13, ['#f0ebff', '#ffffff'], 0, 0, 0.263, 0.053, 0.042)
  stroke(key, [[0.25, 0.2], [0.25, -0.007], [0.208, -0.066], [-0.235, -0.066]], 0.046, '#6543da', 0, 0, 0.34)
  stroke(key, [[-0.08, 0.099], [-0.244, -0.066], [-0.08, -0.225]], 0.046, '#6543da', 0, 0, 0.34)
  return key
}

// Only seen on its own tour step, so the overview keeps its composition.
function calendar(parent) {
  const page = place(parent, new Group(), 0.2, -0.3, 1.2)
  page.rotation.set(-0.08, -0.16, 0.08)
  tile(page, 2.6, 2.5, 0.26, ['#dcd3f2', '#ffffff'], 0, 0, 0, 0.13, 0.06)
  tile(page, 2.6, 0.7, 0.24, ['#c92a7e', '#ff8cc4'], 0, 0.9, 0.06, 0.13, 0.06)
  for (const x of [-0.72, 0.72]) mesh(page, new CylinderGeometry(0.075, 0.075, 0.52, 24), '#5b35d8', x, 1.24, 0.17)
  for (let i = 0; i < 12; i++) {
    const color = i === 5 ? ['#c92a7e', '#ff8cc4'] : i === 2 ? '#ffd15c' : i === 8 ? '#62caa7' : '#cfc7e8'
    tile(page, 0.4, 0.34, 0.09, color, -0.84 + (i % 4) * 0.56, 0.22 - Math.floor(i / 4) * 0.52, 0.12, 0.04, 0.02)
  }
  return page
}

export function buildWorkspace() {
  const root = new Group()
  const body = folder(root)
  const tools = {
    documents: documentSheet(body), spreadsheets: spreadsheet(body),
    notes: sticky(root), whiteboards: pencil(root), typing: keycap(root), calendar: calendar(root),
  }
  const clip = stroke(root, [
    [-0.22, 0.02], [-0.22, -0.46], [-0.14, -0.62], [0.04, -0.67], [0.21, -0.54],
    [0.22, -0.27], [0.22, 0.45], [0.16, 0.59], [0.013, 0.625], [-0.105, 0.51],
    [-0.106, -0.35], [-0.054, -0.45], [0.059, -0.42], [0.075, -0.19], [0.075, 0.28],
  ], 0.057, '#fe729d', -3.04, -1.56, 1.08)
  clip.rotation.set(0.01, -0.24, -0.58)
  const accents = [
    clip, spark(root, 0.43, -2.71, 2.41, -0.05), spark(root, 0.32, 3.29, -1.78, -0.3),
    mesh(root, new SphereGeometry(0.19, 32, 24), '#ac8aff', 2.93, 2.17, 0.26, 0.25),
    mesh(root, new SphereGeometry(0.12, 24, 16), '#ffab3d', -1.91, -2.59, 0.85, 0.25),
  ]
  // Flatten the hierarchy once so each tool can travel freely during the tour.
  for (const tool of Object.values(tools)) root.attach(tool)
  return { root, tools, accents, body }
}
