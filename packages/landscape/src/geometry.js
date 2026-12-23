import { sampleCubic } from './cubic.js'
import { strokes } from './rays.js'
export async function prepareText() {
  text ??= await import('./text.js')
}

export function geometry(el, read, origin) {
  const c = getComputedStyle(el)
  const src = read('source'),
    kind = src === 'auto' ? (el instanceof SVGPathElement ? 'path' : 'shape') : src
  const rect = el.getBoundingClientRect()
  const b = kind === 'shape' ? insetBox(rect, read) : rect
  if (!b) return
  const method = read('text-method'),
    border = Math.max(...['Top', 'Bottom', 'Left', 'Right'].map((s) => num(c['border' + s + 'Width'])))
  const width = read('width'),
    stroke = c.stroke !== 'none' ? num(c.strokeWidth) : 0
  const fallback = kind === 'shape' ? border : kind === 'path' ? stroke : 0
  const size = width && width !== 'auto' ? num(width) : fallback || 1
  const corners = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((s) => c['border' + s + 'Radius'])
  const key = JSON.stringify([
    kind,
    method,
    b.width,
    b.height,
    border,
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
    let d, box
    if (kind === 'path') d = c.d?.match(/^path\("(.*)"\)$/)?.[1] || el.getAttribute('d') || ''
    else if (kind === 'text') {
      if (el.children.length || !el.textContent.trim()) return
      d = text.textPath(el, method, dots)
    } else {
      const inset = Math.min(border, b.width, b.height) / 2
      const radii = normalizedRadii(b.width, b.height, corners, inset)
      d = rounded(b.width, b.height, radii, inset)
      const radius = radii[0][0]
      if (radii.every(([x, y]) => x === radius && y === radius))
        box = [b.width / 2 - inset, b.height / 2 - inset, radius]
    }
    const parts = []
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
    local = { key, d, parts, box }
    cache.set(el, local)
    if (kind === 'shape') {
      if (shared.size >= 100) shared.delete(shared.keys().next().value)
      shared.set(key, local)
    }
  }
  let L = 0
  const m = kind === 'path' && el.getScreenCTM ? el.getScreenCTM() : new DOMMatrix().translate(b.left, b.top)
  if (!m) return
  const geomKey = JSON.stringify([local.d, m.a, m.b, m.c, m.d, m.e - origin.left, m.f - origin.top])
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
    z: num(read('elevation')),
    kind,
    from:
      width && width !== 'auto' ? '--ls-width' : fallback ? (kind === 'path' ? 'stroke-width' : 'border-width') : '1px',
    d: local.d,
  }
}

// Insets modify the source contour before measuring radii, gaps and lamps.
export function insetBox(rect, read) {
  const top = Math.max(0, num(read('inset-top')))
  const bottom = Math.max(0, num(read('inset-bottom')))
  if (!top && !bottom) return rect
  const height = rect.height - top - bottom
  if (height <= 0) return null
  return { left: rect.left, top: rect.top + top, width: rect.width, height }
}

const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path')
let text
const cache = new WeakMap(),
  shared = new Map()
const num = (x) => parseFloat(x) || 0
const transformed = new WeakMap()
function normalizedRadii(w, h, corners, inset) {
  const rad = corners.map((v) => {
    let [x, y = x] = v.split(' ')
    return [num(x) * (x.endsWith('%') ? w / 100 : 1), num(y) * (y.endsWith('%') ? h / 100 : 1)]
  })
  const [a, b, c, d] = rad,
    k = Math.min(1, w / (a[0] + b[0]), w / (c[0] + d[0]), h / (a[1] + d[1]), h / (b[1] + c[1]))
  for (const p of rad) {
    for (let i = 0; i < 2; i++) p[i] = Math.max(0, p[i] * k - inset)
    if (!p[0] || !p[1]) p.fill(0)
  }
  return rad
}

function rounded(w, h, [a, b, c, d], inset) {
  const l = inset,
    r = w - l,
    t = l,
    B = h - l
  const arc = (p, x, y) => (p[0] ? 'A' + p.join(' ') + ' 0 0 1 ' + x + ' ' + y : 'L' + x + ' ' + y)
  return (
    'M' +
    (l + a[0]) +
    ' ' +
    t +
    'H' +
    (r - b[0]) +
    arc(b, r, t + b[1]) +
    'V' +
    (B - c[1]) +
    arc(c, r - c[0], B) +
    'H' +
    (l + d[0]) +
    arc(d, l, B - d[1]) +
    'V' +
    (t + a[1]) +
    arc(a, l + a[0], t) +
    'Z'
  )
}
