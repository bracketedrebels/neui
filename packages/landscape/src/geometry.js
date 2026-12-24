import { sampleCubic } from './cubic.js'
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
  if (kind === 'shape' && shared.has(key)) local = shared.get(key)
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
    if (!shape) {
      // Prefix relative moves with the previous pen position. The synthetic M adds no length.
      let pen = { x: 0, y: 0 }
      for (const raw of d.split(/(?=[Mm])/)) {
        const path = raw.trim()
        if (!path) continue
        probe.setAttribute('d', path[0] === 'm' ? 'M' + pen.x + ' ' + pen.y + ' ' + path : path)
        const L = probe.getTotalLength(),
          n = Math.ceil(L / 1.35)
        if (!Number.isFinite(L)) continue
        pen = probe.getPointAtLength(L)
        if (!L || L > 18000) continue
        if (kind === 'path' && sampleCubic(path, n, parts)) continue
        let prev = probe.getPointAtLength(0)
        for (let i = 1; i <= n; i++) {
          const pt = probe.getPointAtLength((i * L) / n)
          parts.push([prev.x, prev.y, pt.x, pt.y, dots.has(path)])
          prev = pt
        }
      }
    }
    local = { key, d, parts, box, turns: shape?.turns }
    cache.set(el, local)
    if (kind === 'shape') {
      if (shared.size >= 100) shared.delete(shared.keys().next().value)
      shared.set(key, local)
    }
  }
  let L = 0
  const m = kind === 'path' && el.getScreenCTM ? el.getScreenCTM() : new DOMMatrix().translate(b.left, b.top)
  if (!m) return
  const geomKey = JSON.stringify([kind, local.d, local.turns, !!(width && width !== 'auto'), m.a, m.b, m.c, m.d, m.e - origin.left, m.f - origin.top])
  const prior = transformed.get(el)
  const segments = prior?.geomKey === geomKey ? prior.segments : []
  if (segments.length) L = prior.L
  else {
    for (const [a, b, c, d, dot] of local.parts) {
      const x = m.a * a + m.c * b + m.e - origin.left,
        y = m.b * a + m.d * b + m.f - origin.top,
        u = m.a * (c - a) + m.c * (d - b),
        v = m.b * (c - a) + m.d * (d - b),
        l = Math.hypot(u, v)
      if (l > 1e-5) {
        segments.push([x, y, u, v, l, L, dot])
        L += l
      }
    }
    transformed.set(el, { geomKey, segments, L })
  }
  if (!L || !size) return
  const paths = strokes(segments)
  return {
    geomKey,
    box: local.box && [b.left - origin.left + b.width / 2, b.top - origin.top + b.height / 2, ...local.box],
    paths,
    closed: paths.every((p) => p.loop),
    el,
    segments,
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

const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path')
let text
const cache = new WeakMap(),
  shared = new Map()
const num = (x) => parseFloat(x) || 0
const transformed = new WeakMap()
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
      parts.push([x, y, X, Y, false])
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
      const radius = Math.max(rx, ry)
      const n = Math.min(18000, Math.ceil(Math.max(Math.PI * radius / 2.7, Math.sqrt(Math.PI ** 3 * radius / 0.48))))
      for (let j = 1; j < n; j++) {
        const a = j * Math.PI / (2 * n)
        line(cx + rx * (dx * Math.cos(a) - dy * Math.sin(a)), cy + ry * (dy * Math.cos(a) + dx * Math.sin(a)))
      }
      line(cx - dy * rx, cy + dx * ry)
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

// Computed lengths may retain a percentage and an absolute term in calc().
function length(value, size) {
  let result = 0
  for (const [, sign, n, unit] of value.matchAll(/([+-]?)\s*([\d.]+)(px|%)/g))
    result += (sign === '-' ? -1 : 1) * Number(n) * (unit === '%' ? size / 100 : 1)
  return Math.max(0, result)
}
