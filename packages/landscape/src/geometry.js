// Closed polylines follow the SVG/CSS coordinate system, clockwise on outer edges.
export function pathMetrics(points) {
  const edges = [],
    lengths = [0]
  let length = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length]
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      size = Math.hypot(dx, dy)
    if (size < 1e-6) continue
    edges.push({ a, b, normal: [dy / size, -dx / size] })
    length += size
    lengths.push(length)
  }
  return { edges, lengths, length }
}

export function clipArc(path, start, span) {
  const { edges, lengths, length } = path
  if (!edges.length) return []
  // A closed source has no optical seam. Keep its representation invariant as its origin moves.
  const from = span >= 1 ? 0 : (((start % 1) + 1) % 1) * length
  const to = from + Math.min(1, Math.max(0, span)) * length
  const segments = []
  function clip(lo, hi) {
    let first = 0,
      last = edges.length
    while (first < last) {
      const mid = (first + last) >>> 1
      if (lengths[mid + 1] <= lo) first = mid + 1
      else last = mid
    }
    for (let i = first; i < edges.length && lengths[i] <= hi; i++) {
      const { a, b, normal } = edges[i]
      const at = (d) => {
        const t = (d - lengths[i]) / (lengths[i + 1] - lengths[i])
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      }
      const begin = Math.max(lo, lengths[i]),
        end = Math.min(hi, lengths[i + 1])
      if (end > begin || (lo === hi && !segments.length)) segments.push({ a: at(begin), b: at(end), normal })
    }
  }
  clip(from, Math.min(to, length))
  if (to > length) clip(0, to - length)
  return segments
}

export function fitRadii(width, height, radii) {
  const [tl, tr, br, bl] = radii
  const factor = Math.min(
    1,
    width / (tl[0] + tr[0] || 1),
    width / (bl[0] + br[0] || 1),
    height / (tl[1] + bl[1] || 1),
    height / (tr[1] + br[1] || 1),
  )
  return radii.map(([x, y]) => [x * factor, y * factor])
}

// Share the DOM's outer and inner border boxes with both the field and the lights.
export function roundedBox(w, h, radii, widths = [0, 0, 0, 0]) {
  const [t, r, b, l] = widths,
    width = w - l - r,
    height = h - t - b
  if (width <= 0.01 || height <= 0.01) return null
  return {
    w: width,
    h: height,
    x: (l - r) / 2,
    y: (t - b) / 2,
    radii: fitRadii(
      width,
      height,
      radii.map(([rx, ry], i) => [Math.max(0, rx - [l, r, r, l][i]), Math.max(0, ry - [t, t, b, b][i])]),
    ),
  }
}

// CSS superellipse(K) uses the exponent 2^K in the corner's local coordinates.
export function squircleCorner(w, h, radius) {
  const limit = Math.min(w, h) / 2
  const t = limit > 0 ? Math.max(0, Math.min(1, 2 * radius / limit - 1)) : 0
  if (t === 0) return 'squircle'
  if (t === 1) return 'round'
  return 'superellipse(' + (2 - t * t * (3 - 2 * t)) + ')'
}

export function parseCornerExponent(style) {
  const token = style.trim().toLowerCase()
  if (token === 'squircle') return 4
  const match = /^superellipse\(\s*([-+.\de]+)\s*\)/.exec(token)
  const k = match && Number(match[1])
  return Number.isFinite(k) ? 2 ** Math.max(1, Math.min(2, k)) : 2
}

export function cornerExponent(actor) {
  return actor.cornerExponent ?? (actor.quartic ? 4 : 2)
}

export function cornerNorm(x, y, exponent) {
  if (exponent === 2) return Math.sqrt(x * x + y * y)
  if (exponent === 4) return (x ** 4 + y ** 4) ** 0.25
  return (Math.abs(x) ** exponent + Math.abs(y) ** exponent) ** (1 / exponent)
}

export function roundedPath(box, exponent = 2) {
  if (typeof exponent === 'boolean') exponent = exponent ? 4 : 2
  if (!box) return []
  const { w, h, x, y, radii } = box
  const topStart = x + Math.min(w / 2 - radii[1][0], Math.max(-w / 2 + radii[0][0], 0))
  const points = [[topStart, y - h / 2]]
  for (const [j, i] of [1, 2, 3, 0].entries()) {
    const [rx, ry] = radii[i],
      sx = i === 1 || i === 2 ? 1 : -1,
      sy = i < 2 ? -1 : 1
    const cx = x + sx * (w / 2 - rx),
      cy = y + sy * (h / 2 - ry)
    if (rx < 0.01 || ry < 0.01) {
      points.push([x + (sx * w) / 2, y + (sy * h) / 2])
      continue
    }
    const n = Math.max(4, Math.min(48, Math.ceil(Math.sqrt(Math.max(rx, ry)) * 1.6)))
    for (let k = 0; k <= n; k++) {
      const angle = ((j - 1 + k / n) * Math.PI) / 2
      const ax = Math.cos(angle),
        ay = Math.sin(angle)
      const scale = exponent === 2 ? 1 : 1 / cornerNorm(ax, ay, exponent)
      points.push([cx + rx * ax * scale, cy + ry * ay * scale])
    }
  }
  return points
}

// Baked glyphs have empty padding on every edge. Flooding from its corner
// separates openings enclosed by a stroke from gaps that lead outside.
export function enclosedTexels(grid, n) {
  const outside = new Uint8Array(grid.length)
  const queue = new Int32Array(grid.length)
  let end = 0
  function visit(i) {
    if (!outside[i] && grid[i] > 0) {
      outside[i] = 1
      queue[end++] = i
    }
  }
  visit(0)
  for (let j = 0; j < end; j++) {
    const i = queue[j]
    const x = i % n
    if (x > 0) visit(i - 1)
    if (x + 1 < n) visit(i + 1)
    if (i >= n) visit(i - n)
    if (i + n < grid.length) visit(i + n)
  }
  let bits
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] <= 0 || outside[i]) continue
    bits ??= new Uint8Array(Math.ceil(grid.length / 8))
    bits[i >> 3] |= 1 << (i & 7)
  }
  return bits
}

// March a distance level to recover the actual inner lip of a thick glyph,
// including splits or disappearance where opposite strokes meet.
export function isoPaths(grid, n, level) {
  const segments = new Map()
  function vertex(x, y, axis, a, b) {
    const t = (level - a) / (b - a)
    return {
      key: (y * n + x) * 2 + axis,
      p: [((x + (axis === 0 ? t : 0)) / (n - 1)) * 2 - 1, ((y + (axis === 1 ? t : 0)) / (n - 1)) * 2 - 1],
    }
  }
  function link(a, b) {
    for (const [u, v] of [
      [a, b],
      [b, a],
    ]) {
      if (!segments.has(u.key)) segments.set(u.key, { p: u.p, adj: [] })
      segments.get(u.key).adj.push(v.key)
    }
  }
  for (let y = 0; y < n - 1; y++)
    for (let x = 0; x < n - 1; x++) {
      const i = y * n + x,
        a = grid[i],
        b = grid[i + 1],
        c = grid[i + n + 1],
        d = grid[i + n],
        hits = []
      if (a < level !== b < level) hits.push(vertex(x, y, 0, a, b))
      if (b < level !== c < level) hits.push(vertex(x + 1, y, 1, b, c))
      if (d < level !== c < level) hits.push(vertex(x, y + 1, 0, d, c))
      if (a < level !== d < level) hits.push(vertex(x, y, 1, a, d))
      if (hits.length === 4 && (a + b + c + d) / 4 < level !== a < level) hits.push(hits.shift())
      for (let j = 0; j < hits.length; j += 2) link(hits[j], hits[j + 1])
    }
  const paths = [],
    seen = new Set()
  for (const first of segments.keys()) {
    if (seen.has(first)) continue
    let at = first,
      prev = -1
    const points = []
    while (at !== undefined && !seen.has(at)) {
      const v = segments.get(at)
      seen.add(at)
      points.push(v.p)
      const next = v.adj.find((k) => k !== prev)
      prev = at
      at = next
    }
    if (points.length >= 3 && at === first) paths.push(points)
  }
  return paths
}
