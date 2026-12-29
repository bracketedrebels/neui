import { describe, pathData as serialize } from './descriptor.js'
import { pathContour, projectContour } from './contour.js'
import { line, quarter } from './curves.js'

/** Prepare the optional glyph provider before measurement. */
export async function prepareText() {
  text ??= await import('./text.js')
}

/** Resolve local analytic geometry without allocating solver segments. */
export function geometry(el, read, origin, descriptor = describe(el, read)) {
  const b = descriptor.bounds
  const { kind } = descriptor
  const borders = descriptor.widths ?? [0, 0, 0, 0]
  const width = read('width')
  const override = !!(width && width !== 'auto')
  const fallback = descriptor.stroke ?? Math.max(...borders)
  const size = override ? num(width) : fallback || 1
  const matrix = kind === 'path' ? descriptor.matrix : identity
  if (!matrix || !size) return
  const { a, b: skew, c, d } = matrix
  const linear = [a, skew, c, d].join(',')
  const tx = (kind === 'path' ? matrix.e : b.left) - origin.left
  const ty = (kind === 'path' ? matrix.f : b.top) - origin.top
  const border = kind === 'rectangle' || kind === 'ellipse'
  const corners = descriptor.corners?.map(({ x, y }) => (x === y ? x : x + ' ' + y)) ?? Array(4).fill('50%')
  const shapes = descriptor.corners?.map((c) => normalizeCorner(c.shape)) ?? Array(4).fill('round')
  const path = kind === 'path' ? serialize(descriptor) : null
  const key =
    kind === 'path'
      ? 'path:' + path
      : JSON.stringify([
          kind,
          b.width,
          b.height,
          ...borders,
          ...corners,
          ...shapes,
          descriptor.method,
          descriptor.fontSize,
          descriptor.letterSpacing,
          descriptor.text,
        ])
  const prior = cache.get(el)
  let local = prior?.key === key ? prior.local : border ? shared.get(key) : undefined
  if (!local) {
    if (border) {
      local = borderPath(b.width, b.height, corners, borders, shapes, kind)
      if (shared.size >= 100) shared.delete(shared.keys().next().value)
      shared.set(key, local)
    } else {
      if (kind === 'text' && (el.children.length || !descriptor.text.trim())) return
      const groups = kind === 'text' ? text.textPath(descriptor) : [{ path }]
      local = pathContour(groups, prior?.local.runs)
    }
  }
  if (!local?.length || !Number.isFinite(local.length)) return
  const contour = prior?.local === local && prior.linear === linear ? prior.contour : projectContour(local, matrix)
  if (!contour.length || !Number.isFinite(contour.length)) return
  if (contour !== prior?.contour) cache.set(el, { key, linear, local, contour })
  const shapeKey = key + ':' + linear + ':' + override
  return {
    el,
    kind,
    contour,
    shapeKey,
    geomKey: shapeKey + ':' + tx + ',' + ty,
    tx,
    ty,
    closed: contour.closed,
    L: contour.length,
    box: contour.box && [tx + b.width / 2, ty + b.height / 2, ...contour.box],
    turns: override ? undefined : contour.turns,
    width: size,
    z: num(read('elevation')),
    from: override ? '--ls-width' : fallback ? (kind === 'path' ? 'stroke-width' : 'border-width') : '1px',
  }
}

/** Build semantic border spans with shared, centre-relative corner primitives. */
export function borderPath(w, h, corners, widths, shapes = [], kind = 'rectangle') {
  const [top, right, bottom, left] = widths.map((v) => v / 2)
  const l = left,
    r = w - right,
    t = top,
    b = h - bottom
  const rad = corners.map((value) => {
    const [x, y = x] = value.trim().split(/\s+(?![^()]*\))/)
    return [length(x, w), length(y, h)]
  })
  // CSS scales all radii by a common factor when any edge overflows.
  const scale = Math.min(
    1,
    w / (rad[0][0] + rad[1][0]),
    w / (rad[2][0] + rad[3][0]),
    h / (rad[0][1] + rad[3][1]),
    h / (rad[1][1] + rad[2][1]),
  )
  rad.forEach((v, i) => {
    v[0] = Math.max(0, v[0] * scale - (i === 0 || i === 3 ? left : right))
    v[1] = Math.max(0, v[1] * scale - (i < 2 ? top : bottom))
    if (!v[0] || !v[1]) v.fill(0)
  })
  // A small radius may have collapsed after the independent insets.
  const fit = Math.min(
    1,
    (r - l) / (rad[0][0] + rad[1][0]),
    (r - l) / (rad[2][0] + rad[3][0]),
    (b - t) / (rad[0][1] + rad[3][1]),
    (b - t) / (rad[1][1] + rad[2][1]),
  )
  if (fit < 1)
    for (const v of rad) {
      v[0] *= fit
      v[1] *= fit
    }
  const uniform = widths.every((n) => n === widths[0])
  const radius = rad[0][0]
  const box =
    uniform && shapes.every((s) => s === 'round') && rad.every(([x, y]) => x === radius && y === radius)
      ? [(r - l) / 2, (b - t) / 2, radius]
      : undefined
  let x = l + rad[0][0],
    y = t,
    total = 0
  const spans = [],
    turns = []
  const names = ['top', 'right', 'bottom', 'left']
  const labels = ['top-left', 'top-right', 'bottom-right', 'bottom-left']
  function add(curve, source, x = 0, y = 0, widths) {
    spans.push({ curve, source, x, y, widths, start: total, end: total + curve.length, dot: false })
    total += curve.length
  }
  function corner(i, cx, cy) {
    const side = (i + 3) % 4
    const [rx, ry] = rad[i]
    const curve = quarter(i, rx, ry, shapes[i] ?? 'round')
    if (kind === 'rectangle') {
      add(line(x, y, cx + curve.from[0], cy + curve.from[1]), { kind, side: names[side] })
    }
    const pair = [widths[side], widths[i]]
    turns.push([total, total + curve.length, ...pair])
    add(curve, kind === 'ellipse' ? { kind, quadrant: i } : { kind, corner: labels[i] }, cx, cy, pair)
    x = cx + curve.to[0]
    y = cy + curve.to[1]
  }
  corner(1, r - rad[1][0], t + rad[1][1])
  corner(2, r - rad[2][0], b - rad[2][1])
  corner(3, l + rad[3][0], b - rad[3][1])
  corner(0, l + rad[0][0], t + rad[0][1])
  return { border: true, closed: true, spans, length: total, box, turns: uniform ? undefined : turns }
}

const identity = { a: 1, b: 0, c: 0, d: 1 }
let text
const cache = new WeakMap(),
  shared = new Map()
const num = (x) => parseFloat(x) || 0

// Computed lengths may retain a percentage and an absolute term in calc().
function length(value, size) {
  let result = 0
  for (const [, sign, n, unit] of value.matchAll(/([+-]?)\s*([\d.]+)(px|%)/g))
    result += (sign === '-' ? -1 : 1) * Number(n) * (unit === '%' ? size / 100 : 1)
  return Math.max(0, result)
}

function normalizeCorner(shape) {
  return shape === 'superellipse(1)' ? 'round' : shape
}
