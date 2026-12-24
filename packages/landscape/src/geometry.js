import { sampleCubic, straightPath } from './cubic.js'
import { strokes } from './rays.js'
export async function prepareText() {
  text ??= await import('./text.js')
}

export function geometry(el, read, origin) {
  const c = getComputedStyle(el),
    b = el.getBoundingClientRect()
  const src = read('source'),
    kind = src === 'auto' ? (el instanceof SVGPathElement ? 'path' : 'shape') : src
  const method = read('text-method'),
    borders = ['Top', 'Right', 'Bottom', 'Left'].map((s) => num(c['border' + s + 'Width'])),
    border = Math.max(...borders)
  const width = read('width'),
    stroke = c.stroke !== 'none' ? num(c.strokeWidth) : 0
  const fallback = kind === 'shape' ? border : kind === 'path' ? stroke : 0
  const size = width && width !== 'auto' ? num(width) : fallback || 1
  // SVG samples are in path coordinates. Even a translation can change the
  // rounded screen bounds. The matrix below keys the transformed segments.
  const pathData = kind === 'path' ? c.d?.match(/^path\("(.*)"\)$/)?.[1] || el.getAttribute('d') || '' : null
  const corners = kind === 'path'
    ? []
    : ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((s) => c['border' + s + 'Radius'])
  const key = pathData !== null
    ? 'path:' + pathData
    : kind === 'shape' ? JSON.stringify([kind, b.width, b.height, ...borders, ...corners])
    : JSON.stringify([
        kind,
        method,
        b.width,
        b.height,
        ...borders,
        ...corners,
        c.font,
        c.letterSpacing,
        kind === 'text' ? el.textContent : null,
        el.getAttribute('d'),
        c.d,
      ])
  let local = cache.get(el)
  if (local?.key !== key && kind === 'shape' && shared.has(key)) local = shared.get(key)
  if (local?.key !== key) {
    const dots = new Set()
    let d, box, shape
    if (pathData !== null) d = pathData
    else if (kind === 'text') {
      if (el.children.length || !el.textContent.trim()) return
      d = text.textPath(el, method, dots)
    } else {
      shape = borderPath(b.width, b.height, corners, borders)
      d = shape.d
      box = shape.box
    }
    const parts = shape?.parts ?? []
    const runs = kind === 'path' ? new Map() : undefined
    if (!shape) {
      let pen = { x: 0, y: 0 }
      for (const raw of d.split(/(?=[Mm])/)) {
        const path = raw.trim()
        if (!path) continue
        // Relative moves depend on the previous endpoint, even if their text stayed identical.
        const absolute = path[0] === 'm' ? 'M' + pen.x + ' ' + pen.y + ' ' + path : path
        const prior = runs ? local?.runs?.get(absolute) : undefined
        const run = prior ?? sample(absolute, dots.has(path), kind === 'path')
        if (!run) continue
        runs?.set(absolute, run)
        pen = run.end
        for (const part of run.parts) parts.push(part)
      }
    }
    local = { key, d, parts, runs, box, turns: shape?.turns, projected: shape && project(parts) }
    if (kind === 'shape') {
      if (shared.size >= 100) shared.delete(shared.keys().next().value)
      shared.set(key, local)
    }
  }
  cache.set(el, local)
  const matrix = kind === 'path' && el.getScreenCTM ? el.getScreenCTM() : { a: 1, b: 0, c: 0, d: 1, e: b.left, f: b.top }
  if (!matrix) return
  const { a, b: skew, c: shear, d, e, f } = matrix
  const tx = e - origin.left, ty = f - origin.top
  const override = !!(width && width !== 'auto')
  const prior = transformed.get(el)
  let projection = prior?.projection
  if (!projection || projection.local !== local || projection.a !== a || projection.skew !== skew ||
      projection.shear !== shear || projection.d !== d || projection.override !== override) {
    const data = local.projected ?? project(local.parts, matrix)
    const shapeKey = JSON.stringify([kind, local.d, local.turns, override, a, skew, shear, d])
    projection = { local, a, skew, shear, d, override, shapeKey, data }
  }
  const { L, paths, closed } = projection.data
  if (!L || !size) return
  let placement = prior
  if (prior?.projection !== projection || prior.tx !== tx || prior.ty !== ty) {
    const segments = translate(projection.data.segments, tx, ty)
    placement = { projection, tx, ty, segments }
    transformed.set(el, placement)
  }
  const { shapeKey } = projection
  return {
    geomKey: shapeKey + ':' + tx + ',' + ty,
    shapeKey, tx, ty,
    localSegments: projection.data.segments,
    box: local.box && [b.left - origin.left + b.width / 2, b.top - origin.top + b.height / 2, ...local.box],
    paths,
    closed,
    el,
    segments: placement.segments,
    L,
    width: size,
    turns: width && width !== 'auto' ? undefined : local.turns,
    z: num(read('elevation')),
    kind,
    from:
      width && width !== 'auto' ? '--ls-width' : fallback ? (kind === 'path' ? 'stroke-width' : 'border-width') : '1px',
    d: local.d,
  }
}

// Use the four CSS border centrelines. The exposed path and the sampled
// segments share their tangent points, including corners with zero radius.
export function borderPath(w, h, corners, widths) {
  const [top, right, bottom, left] = widths.map(v => v / 2)
  const l = left, r = w - right, t = top, b = h - bottom
  const rad = corners.map(value => {
    const [x, y = x] = value.trim().split(/\s+(?![^()]*\))/)
    return [length(x, w), length(y, h)]
  })
  // CSS scales all radii by a common factor when any edge overflows.
  const scale = Math.min(1, w / (rad[0][0] + rad[1][0]), w / (rad[2][0] + rad[3][0]),
    h / (rad[0][1] + rad[3][1]), h / (rad[1][1] + rad[2][1]))
  rad.forEach((v, i) => {
    v[0] = Math.max(0, v[0] * scale - (i === 0 || i === 3 ? left : right))
    v[1] = Math.max(0, v[1] * scale - (i < 2 ? top : bottom))
    if (!v[0] || !v[1]) v.fill(0)
  })
  // A small radius may have collapsed after the independent insets.
  const fit = Math.min(1, (r-l) / (rad[0][0]+rad[1][0]), (r-l) / (rad[2][0]+rad[3][0]),
    (b-t) / (rad[0][1]+rad[3][1]), (b-t) / (rad[1][1]+rad[2][1]))
  if (fit < 1) for (const v of rad) { v[0] *= fit; v[1] *= fit }
  const uniform = widths.every(n => n === widths[0])
  const radius = rad[0][0]
  const box = uniform && rad.every(([x,y]) => x === radius && y === radius)
    ? [(r-l)/2, (b-t)/2, radius] : undefined
  let x = l + rad[0][0], y = t, total = 0
  let d = 'M' + x + ' ' + y
  const parts = [], turns = []
  function line(X, Y) {
    const len = Math.hypot(X - x, Y - y)
    if (len > 1e-5) {
      parts.push([x, y, X - x, Y - y, len, total, false])
      total += len
    }
    x = X
    y = Y
  }
  function corner(i, cx, cy, dx, dy) {
    const [rx, ry] = rad[i]
    line(cx + dx * rx, cy + dy * ry)
    d += (dx ? 'V' + y : 'H' + x)
    const start = total
    if (rx && ry) {
      for (const part of quarter(i, rx, ry, dx, dy)) {
        parts.push([cx + part[0], cy + part[1], part[2], part[3], part[4], total, false])
        total += part[4]
      }
      x = cx - dy * rx
      y = cy + dx * ry
      d += 'A' + rx + ' ' + ry + ' 0 0 1 ' + x + ' ' + y
    }
    turns.push([start, total, widths[(i+3)%4], widths[i]])
  }
  corner(1, r-rad[1][0], t+rad[1][1], 0, -1)
  corner(2, r-rad[2][0], b-rad[2][1], 1, 0)
  corner(3, l+rad[3][0], b-rad[3][1], 0, 1)
  corner(0, l+rad[0][0], t+rad[0][1], -1, 0)
  return { d: d + 'Z', parts: total > 18000 ? [] : parts, box, turns: uniform ? undefined : turns }
}

function sample(path, dot, svg) {
  probe.setAttribute('d', path)
  const length = probe.getTotalLength()
  if (!Number.isFinite(length)) return
  const parts = [], end = probe.getPointAtLength(length)
  const count = Math.ceil(length / 1.35)
  if (length && length <= 18000 && !(svg && (straightPath(path, parts) || sampleCubic(path, count, parts)))) {
    let prev = probe.getPointAtLength(0)
    for (let i = 1; i <= count; i++) {
      const pt = i === count ? end : probe.getPointAtLength((i * length) / count)
      parts.push([prev.x, prev.y, pt.x, pt.y, dot])
      prev = pt
    }
  }
  return { parts, end }
}

function project(parts, matrix) {
  let L = 0
  const segments = matrix ? [] : parts
  if (!matrix) {
    // DOM borders already carry exact segment lengths and cumulative distances.
    const last = parts.at(-1)
    if (last) {
      L = last[4] + last[5]
      // A CSS rectangle is a single loop, even with asymmetric or square corners.
      const paths = [{ first: 0, last: parts.length - 1, start: 0, end: L, loop: true, left: false, right: false }]
      return { segments, paths, closed: true, L }
    }
  } else {
    const { a, b, c, d } = matrix
    for (const [x, y, endX, endY, dot] of parts) {
      const dx = endX - x, dy = endY - y
      const u = a * dx + c * dy, v = b * dx + d * dy
      const length = Math.hypot(u, v)
      if (length <= 1e-5) continue
      segments.push([a * x + c * y, b * x + d * y, u, v, length, L, dot])
      L += length
    }
  }
  const paths = strokes(segments)
  return { segments, paths, closed: paths.every(p => p.loop), L }
}

function translate(segments, x, y) {
  if (!x && !y) return segments
  return segments.map(s => [s[0] + x, s[1] + y, s[2], s[3], s[4], s[5], s[6]])
}

const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path')
let text
const cache = new WeakMap(),
  shared = new Map()
const num = (x) => parseFloat(x) || 0
const transformed = new WeakMap()
// Computed lengths may retain a percentage and an absolute term in calc().
function length(value, size) {
  let result = 0
  for (const [, sign, n, unit] of value.matchAll(/([+-]?)\s*([\d.]+)(px|%)/g))
    result += (sign === '-' ? -1 : 1) * Number(n) * (unit === '%' ? size / 100 : 1)
  return Math.max(0, result)
}

// Cache relative vectors, not screen positions. Bound retention for animated radii.
const quarters = new Map()
function quarter(index, rx, ry, dx, dy) {
  const key = index + ':' + rx + ',' + ry
  if (quarters.has(key)) return quarters.get(key)
  const radius = Math.max(rx, ry)
  const n = Math.min(18000, Math.ceil(Math.max(Math.PI * radius / 2.7, Math.sqrt(Math.PI ** 3 * radius / 0.48))))
  const parts = []
  let x = dx * rx, y = dy * ry
  for (let j = 1; j <= n; j++) {
    const a = j * Math.PI / (2 * n)
    const cos = j === n ? 0 : Math.cos(a), sin = j === n ? 1 : Math.sin(a)
    const u = rx * (dx * cos - dy * sin), v = ry * (dy * cos + dx * sin)
    const length = Math.hypot(u - x, v - y)
    if (length > 1e-5) parts.push([x, y, u - x, v - y, length])
    x = u
    y = v
  }
  if (n <= 512) {
    if (quarters.size >= 64) quarters.delete(quarters.keys().next().value)
    quarters.set(key, parts)
  }
  return parts
}
