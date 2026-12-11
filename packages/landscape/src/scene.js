import { bakeGlyphDrape } from './glyph-drape.js'
import { clipArc, cornerExponent, parseCornerExponent, enclosedTexels, fitRadii, isoPaths, pathMetrics, roundedBox, roundedPath } from './geometry.js'

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
export function unpackMaterial(config) {
  let nextLayer = Object.keys(config.glyphs).length
  const decode = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
  function field(encoded, precision) {
    const view = new DataView(decode(encoded).buffer)
    return Float32Array.from({ length: view.byteLength / 2 }, (_, i) => view.getInt16(i * 2, true) / precision)
  }
  const glyphs = Object.fromEntries(
    Object.entries(config.glyphs).map(([name, value], layer) => {
      const grid = field(value.field, 16384)
      const drape = value.drape ? field(value.drape, 4096) : bakeGlyphDrape(value.contours, config.fieldSize)
      const openings = value.openings === undefined ? enclosedTexels(grid, config.fieldSize) : decode(value.openings)
      const glyph = { ...value, grid, drapeGrid: drape, drapeLayer: nextLayer++, layer, spanLayer: layer, n: config.fieldSize }
      if (openings?.length) {
        glyph.spanGrid = grid.map((v, i) => (openings[i >> 3] & (1 << (i & 7)) ? -v : v))
        glyph.spanLayer = nextLayer++
      }
      return [name, glyph]
    }),
  )
  return { ...config, glyphs }
}
function radius(raw, w, h) {
  const values = raw.split(/\s+/)
  const length = (s, size) => (s.endsWith('%') ? (parseFloat(s) * size) / 100 : parseFloat(s) || 0)
  return [length(values[0], w), length(values[1] || values[0], h)]
}
const num = (css, key, fallback = 0) => {
  const raw = parseFloat(css.getPropertyValue('--neui-' + key))
  return Number.isFinite(raw) ? raw : fallback
}
const colors = new Map()
let colorContext
function rgba(value) {
  const color = value.trim()
  if (colors.has(color)) return colors.get(color)
  let result
  if (color === 'transparent') result = [0, 0, 0, 0]
  else if (/^#[0-9a-f]{6}$/i.test(color)) result = [...[1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255), 1]
  else if (/^rgba?\([\d.,\s]+\)$/.test(color)) {
    const [r, g, b, a = 1] = color.match(/[\d.]+/g).map(Number)
    result = [r / 255, g / 255, b / 255, a]
  } else if (color) {
    // Resolve named, wide-gamut and perceptual CSS colours to the renderer's sRGB primaries.
    colorContext ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    if (colorContext) {
      colorContext.clearRect(0, 0, 1, 1)
      colorContext.fillStyle = color
      colorContext.fillRect(0, 0, 1, 1)
      result = Array.from(colorContext.getImageData(0, 0, 1, 1).data, v => v / 255)
    }
  }
  result ??= [1, 0.75, 0.43, 1]
  if (colors.size >= 128) colors.clear()
  colors.set(color, result)
  return result
}
// Composite CSS background colours front to back in sRGB. Pack the result so
// equal colours share a scene key across DOM reads and worker messages.
export function readBackdrop(node, pageColor) {
  const channels = [0, 0, 0]
  let remaining = 1
  for (let el = node; el && remaining > 0; el = el.parentElement) {
    const value = getComputedStyle(el).backgroundColor
    if (!value || value === 'transparent' || value === 'rgba(0, 0, 0, 0)') continue
    const color = rgba(value)
    for (let i = 0; i < 3; i++) channels[i] += remaining * color[3] * color[i]
    remaining *= 1 - color[3]
  }
  if (remaining > 0) {
    const value = pageColor()
    const base = value && value.toLowerCase() !== 'canvas' ? rgba(value) : [1, 1, 1]
    for (let i = 0; i < 3; i++) channels[i] += remaining * base[i]
  }
  return channels.reduce((packed, v) => packed * 256 + Math.round(255 * v), 0)
}

// Transformed DOMRects can vary by a few floating-point units during a shared scroll.
// Compare against the last accepted measurement so genuine subpixel motion accumulates.
export function stableCssPixel(value, previous) {
  return Math.abs(value - previous) < 1 / 1024 ? previous : value
}

export function readActor(node, origin, material, previous, css = getComputedStyle(node)) {
  const rect = node.getBoundingClientRect(),
    w = stableCssPixel(rect.width, previous?.w),
    h = stableCssPixel(rect.height, previous?.h)
  const radii = fitRadii(
    w,
    h,
    ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'].map((p) =>
      radius(css[p], w, h),
    ),
  )
  const border = ['borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth'].map(
    (k) => parseFloat(css[k]) || 0,
  )
  const custom = css.getPropertyValue('--neui-contour-width').trim()
  const widths = custom && custom !== 'auto' ? Array(4).fill(Math.max(0, parseFloat(custom) || 0)) : border
  const sources = ['', '-2'].map((s) => ({
    at: num(css, 'light-at' + s) / 100,
    length: clamp(num(css, 'light-length' + s) / 100, 0, 1),
    width: num(css, 'light-width' + s, 1),
    power: Math.max(0, num(css, 'light-strength' + s)),
    color: rgba(css.getPropertyValue('--neui-light-color' + s)).slice(0, 3),
  }))
  return {
    x: stableCssPixel(rect.left - origin.left + w / 2, previous?.x),
    y: stableCssPixel(rect.top - origin.top + h / 2, previous?.y),
    w,
    h,
    radii,
    widths,
    cornerExponent: parseCornerExponent(
      css.getPropertyValue('corner-top-left-shape') ||
      css.getPropertyValue('corner-shape') ||
      css.getPropertyValue('--corner-fallback')
    ),
    glyph: material.glyphs[css.getPropertyValue('--neui-glyph').trim()] ?? material.glyphs[node.dataset.glyph],
    castShadow: css.getPropertyValue('--neui-cast-shadow').trim() === 'on',
    receiveLight: css.getPropertyValue('--neui-receive-light').trim() === 'on',
    rim: css.getPropertyValue('--neui-contact').trim() === 'contour',
    backed: css.getPropertyValue('--neui-support').trim() === 'backed',
    e: num(css, 'elevation'),
    curve: clamp(num(css, 'face-curvature'), -1, 1),
    bevel: Math.max(0, num(css, 'bevel')),
    sources,
  }
}

// Full source diameter in CSS pixels, independent of the contour geometry.
export function sourceRadius(source) {
  return Math.max(0, source.width ?? 1) / 2
}

export function hasLocalLight(actor) {
  return actor.sources.some(source => source.power > 0 && sourceRadius(source) > 0)
}

export function dimensions(a, material) {
  const thickness = Math.min(...a.widths)
  const available = a.rim ? thickness / 2 : Math.min(a.w, a.h) * (a.glyph ? 0.075 : 0.5)
  const bevel = Math.min(a.bevel, Math.abs(a.e), Math.max(0, available))
  const span = a.backed && a.e < 0 ? 0 : Math.min(Math.max(a.w, a.h) * 1.5, Math.abs(a.e) * (1 + 3 * material.tension))
  return { bevel, span }
}
export function glyphDistance({ n, grid }, x, y) {
  const u = clamp(((x + 1) * (n - 1)) / 2, 0, n - 1),
    v = clamp(((y + 1) * (n - 1)) / 2, 0, n - 1)
  const ix = Math.min(Math.floor(u), n - 2),
    iy = Math.min(Math.floor(v), n - 2),
    tx = u - ix,
    ty = v - iy,
    i = iy * n + ix
  return (grid[i] * (1 - tx) + grid[i + 1] * tx) * (1 - ty) + (grid[i + n] * (1 - tx) + grid[i + n + 1] * tx) * ty
}
function glyphPaths(g, offset, scale) {
  const paths = offset === 0 ? g.contours : isoPaths(g.grid, g.n, -offset / scale)
  // Orient every lip so the right-hand normal points out of the glyph.
  return paths.map((points) => {
    const ref = g.contours.reduce(
      (best, p) => (points.some((q) => Math.hypot(q[0] - p[0][0], q[1] - p[0][1]) < 0.15) ? p : best),
      g.contours[0],
    )[0]
    let start = 0
    for (let i = 1; i < points.length; i++)
      if (
        Math.hypot(points[i][0] - ref[0], points[i][1] - ref[1]) <
        Math.hypot(points[start][0] - ref[0], points[start][1] - ref[1])
      )
        start = i
    const ordered = points.slice(start).concat(points.slice(0, start))
    const [p, q] = ordered,
      dx = q[0] - p[0],
      dy = q[1] - p[1],
      l = Math.hypot(dx, dy) || 1
    const x = (p[0] + q[0]) / 2,
      y = (p[1] + q[1]) / 2
    if (
      glyphDistance(g, x + (dy / l) * 0.01, y - (dx / l) * 0.01) <
      glyphDistance(g, x - (dy / l) * 0.01, y + (dx / l) * 0.01)
    )
      ordered.splice(1, ordered.length - 1, ...ordered.slice(1).reverse())
    return ordered.map(([x, y]) => [x * scale, y * scale])
  })
}
export function lightPaths(a, material) {
  const { bevel } = dimensions(a, material),
    seat = bevel,
    thickness = a.widths.reduce((x, y) => x + y, 0) / 4
  if (a.rim && Math.max(...a.widths) <= 0) return []
  const scale = Math.min(a.w, a.h) / 2,
    paths = []
  function append(insets, inner) {
    if (a.glyph) {
      const offset = insets.reduce((x, y) => x + y, 0) / 4
      for (const path of glyphPaths(a.glyph, offset, scale)) paths.push({ path: pathMetrics(path), inner })
    } else {
      const box = roundedBox(a.w, a.h, a.radii, insets)
      if (box) paths.push({ path: pathMetrics(roundedPath(box, cornerExponent(a))), inner })
    }
  }
  append(Array(4).fill(seat), false)
  if (a.rim && (a.glyph ? thickness < scale : roundedBox(a.w, a.h, a.radii, a.widths)))
    append(
      a.widths.map((v) => Math.max(0, v - seat)),
      true,
    )
  return paths
}
// A compound SVG has one perimeter coordinate per source. Keep its separate
// loops as individual edges so crossing a subpath boundary adds no connecting line.
function perimeter(contours) {
  if (contours.length < 2) return contours[0]?.path
  const edges = [],
    lengths = [0]
  let length = 0
  for (const { path } of contours) {
    for (let i = 0; i < path.edges.length; i++) {
      edges.push(path.edges[i])
      lengths.push(length + path.lengths[i + 1])
    }
    length += path.length
  }
  return { edges, lengths, length }
}

export function sourceTracks(actor, material) {
  const paths = lightPaths(actor, material).filter(({ path }) => path.edges.length)
  const outer = perimeter(paths.filter(({ inner }) => !inner))
  const inner = perimeter(paths.filter((p) => p.inner))
  if (!outer && !inner) return []
  const { bevel } = dimensions(actor, material)
  const sharedLip = !!inner && !!outer && actor.widths.every((w) => Math.abs(w - 2 * bevel) < 1e-5)
  const first = { path: outer || inner, inner: !outer, sharedLip }
  const second = inner && outer && !sharedLip ? { path: inner, inner: true, sharedLip: false } : first
  return [first, second]
}

export function sourceArc(track, source) {
  const { path, inner } = track
  return { edges: clipArc(path, source.at, source.length), inner, length: path.length * source.length }
}

export function sourceSegments(actor, { edges, inner }) {
  const data = []
  const direction = inner ? -1 : 1
  for (const { a, b, normal } of edges) {
    data.push(
      a[0] + actor.x,
      a[1] + actor.y,
      b[0] + actor.x,
      b[1] + actor.y,
      normal[0] * direction,
      normal[1] * direction,
    )
  }
  return new Float32Array(data)
}

// Both optical passes consume the same clipped arc. Its integrated energy
// depends on its own length, independent of the other lamp and tessellation.
export function lineDensity(length) {
  return 1 / length + 1 / 62
}
export function irradianceSegments(actor, { edges, inner, length }) {
  const values = []
  if (!edges.length) return new Float32Array()
  if (length < 1e-5) {
    const { a } = edges[0]
    return new Float32Array([actor.x + a[0], actor.y + a[1], actor.x + a[0], actor.y + a[1], 0, 0, 1])
  }
  const density = lineDensity(length)
  let run
  function flush() {
    if (!run) return
    // Fit the section through the arclength midpoint of the original outline.
    // Its endpoints and total power stay shared even at the seam of a closed arc.
    const { a, b, arc, knots } = run
    const next = knots.findIndex((knot) => knot.length >= arc / 2)
    const left = knots[next - 1], right = knots[next]
    const fraction = (arc / 2 - left.length) / (right.length - left.length)
    const bend = [0, 1].map((i) => left.p[i] + fraction * (right.p[i] - left.p[i]) - (a[i] + b[i]) / 2)
    // Orient the inner lip towards the opening, just as the outer lip faces the exterior.
    const [from, to] = inner ? [b, a] : [a, b]
    values.push(actor.x + from[0], actor.y + from[1], actor.x + to[0], actor.y + to[1], ...bend, arc * density)
    run = null
  }
  for (const { a, b, normal } of edges) {
    // Separate SVG subpaths can have aligned tangents but no connecting filament.
    if (run && Math.hypot(run.b[0] - a[0], run.b[1] - a[1]) > 1e-5) flush()
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      size = Math.hypot(dx, dy)
    const count = Math.ceil(size / 32)
    for (let j = 0; j < count; j++) {
      const step = size / count
      if (run && (run.arc + step > 32 || run.normal[0] * normal[0] + run.normal[1] * normal[1] < 0.955)) flush()
      if (!run) {
        const start = [a[0] + (dx * j) / count, a[1] + (dy * j) / count]
        run = { a: start, normal, arc: 0, knots: [{ p: start, length: 0 }] }
      }
      run.arc += step
      run.b = [a[0] + (dx * (j + 1)) / count, a[1] + (dy * (j + 1)) / count]
      run.knots.push({ p: run.b, length: run.arc })
    }
  }
  flush()
  return new Float32Array(values)
}

export function frameSummary(intervals) {
  const sorted = [...intervals].sort((a, b) => a - b)
  const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length
  return {
    frames: sorted.length,
    fps: 1000 / mean,
    p50: sorted[Math.floor((sorted.length - 1) * 0.5)],
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
  }
}
export function meetsBudget(stats) {
  // 59.94 Hz displays and RAF timestamps use fractional periods.
  return stats.frames >= 60 && stats.fps >= 59.4 && stats.p95 <= 17.1
}
