import { strokes, breaks } from './rays.js'
import { taper, widthAt } from './profile.js'
import { raster, step } from './kernel.js'

export function heights(fields, W, H) {
  const w = Math.ceil(W / step) + 1,
    h = Math.ceil(H / step) + 1,
    data = new Float32Array(w * h * 4)
  data.fill(0.5)
  for (const box of fields) {
    const { w: b, h: c, H: values, x, y } = box
    const tmp = new Float32Array(values.length),
      G = tmp.slice()
    for (let j = 2; j < values.length - 2; j++)
      tmp[j] = (values[j - 2] + values[j + 2] + 4 * (values[j - 1] + values[j + 1]) + 6 * values[j]) / 16
    for (let j = 2 * b; j < values.length - 2 * b; j++)
      G[j] = (tmp[j - 2 * b] + tmp[j + 2 * b] + 4 * (tmp[j - b] + tmp[j + b]) + 6 * tmp[j]) / 16
    for (let j = Math.max(1, -y); j < Math.min(c - 1, h - y); j++)
      for (let i = Math.max(1, -x); i < Math.min(b - 1, w - x); i++) {
        const k = j * b + i,
          p = 4 * ((j + y) * w + i + x)
        data[p] = 0.5 + values[k] / 32
        data[p + 1] = 0.5 + (G[k + 1] - G[k - 1]) / 30
        data[p + 2] = 0.5 + (G[k + b] - G[k - b]) / 30
      }
  }
  return { w, h, data }
}
export function distances(items, W, H, w, h, limit, cache) {
  const atlas = layout(items, W, w, h, limit)
  const pix = W / w
  atlas.tiles.forEach((entry, index) => {
    const g = items[index],
      { x, y, tw, th, pad } = entry
    const key = JSON.stringify([pix, tileIdentity(g, entry, pix)])
    let tile = cache.get(g.el)
    if (tile?.key !== key) {
      const local = g.segments.map(([a, b, ...rest]) => [a - x * pix, b - y * pix, ...rest])
      const data = raster(tw, th, pix, 0.5, false, local, pad, g.paths)
      for (let i = 0; i < data.length; i += 4) if (!Number.isFinite(data[i])) data[i] = pad + 10
      tile = { key, data }
      cache.set(g.el, tile)
    }
    entry.data = tile.data
  })
  return atlas
}
// A distance tile is reusable only at the identical subpixel phase and clip.
// Position-dependent lighting and solver keys still use world coordinates.
export function tileIdentity(g, { x, y, tw, th, pad }, pix) {
  return [g.shapeKey ?? g.geomKey, (g.tx ?? 0) - x * pix, (g.ty ?? 0) - y * pix, tw, th, pad]
}

export function padding(g) {
  return Math.ceil(g.width / 2 + Math.max(10, g.bevel, ...g.lamps.map((a) => Math.abs(a.offset) + 6)))
}
export function layout(items, W, w, h, limit, margin = padding) {
  const pix = W / w,
    tiles = []
  for (const g of items) {
    let l = Infinity,
      r = -Infinity,
      t = Infinity,
      b = -Infinity
    for (const [a, c, u, v] of g.segments) {
      l = Math.min(l, a, a + u)
      t = Math.min(t, c, c + v)
      r = Math.max(r, a, a + u)
      b = Math.max(b, c, c + v)
    }
    const pad = margin(g)
    const x = Math.max(0, Math.floor((l - pad) / pix)),
      y = Math.max(0, Math.floor((t - pad) / pix))
    const tw = Math.max(1, Math.min(w, Math.ceil((r + pad) / pix)) - x),
      th = Math.max(1, Math.min(h, Math.ceil((b + pad) / pix)) - y)
    tiles.push({ x, y, tw, th, pad })
  }
  let row = 0,
    X = 0,
    Y = 0,
    aw = 1
  const width = Math.min(limit, Math.max(w, Math.ceil(Math.sqrt(tiles.reduce((n, a) => n + a.tw * a.th, 0)))))
  for (const tile of tiles) {
    if (X + tile.tw > width) {
      X = 0
      Y += row
      row = 0
    }
    tile.u = X
    tile.v = Y
    row = Math.max(row, tile.th)
    X += tile.tw
    aw = Math.max(aw, X)
  }
  if (aw > limit || Y + row > limit) throw Error('Атлас расстояний превышает размер текстуры')
  return { tiles, aw, ah: Math.max(1, Y + row) }
}
export function sources(items, field) {
  const samples = []
  const { data, w, h } = field ?? {}
  for (const g of items)
    for (const [index, lamp] of g.lamps.entries()) {
      const { power, r, color, soft } = lamp
      if (!power) continue
      intervals(g, lamp, (j, s, weight, path) => {
        const [a, b, u, v, d, k] = g.segments[j],
          t = (s - k) / d
        const x = a + u * t + (lamp.shift?.x ?? 0),
          y = b + v * t + (lamp.shift?.y ?? 0),
          nx = -v / d,
          ny = u / d
        const width = widthAt(g, s)
        if (!width) return
        const offset = width === g.width ? lamp.offset : lamp.offset + (index ? 1 : -1) * (Math.max(0, width - lamp.w) - (g.width - lamp.w)) / 2
        const fade = taper(g, s, path),
          z = g.z * fade
        let energy = power * fade * weight
        if (data && items.length > 1 && g.z > 0) {
          const X = Math.max(0, Math.min(w - 1, x / step)),
            Y = Math.max(0, Math.min(h - 1, y / step))
          const l = Math.min(w - 2, Math.floor(X)),
            m = Math.min(h - 2, Math.floor(Y)),
            f = X - l,
            c = Y - m,
            p = 4 * (m * w + l)
          const height =
            ((1 - c) * ((1 - f) * data[p] + f * data[p + 4]) +
              c * ((1 - f) * data[p + 4 * w] + f * data[p + 4 * w + 4]) -
              0.5) *
            32
          const q = clamp((height - z - 0.025) / 0.325)
          energy *= 1 - q * q * (3 - 2 * q)
        }
        samples.push(
          x + offset * nx,
          y + offset * ny,
          z,
          r,
          nx,
          ny,
          lamp.in,
          lamp.out,
          ...color,
          energy,
          soft,
          clamp(-z / Math.max(1, width / 2)),
          width / 2,
          offset,
        )
      })
    }
  return new Float32Array(samples)
}

// Both backends split emitting intervals at the same pen lifts and wrap points.
export function emission(g, lamp) {
  const { r, at, len } = lamp,
    L = g.L
  const n = Math.min(1800, Math.ceil(L / Math.max(1.8, Math.min(g.z < 0 && g.end ? 3 : 5, r * 0.14)))),
    pitch = L / n
  const closed = g.source?.closed ?? g.closed
  const start = closed && (len === 1 || at === 1) ? 0 : at * L,
    span = Math.max(0, closed ? len * L : Math.min(len * L, L - start))
  const first = Math.floor(start / pitch),
    count = span ? Math.ceil((start + span) / pitch) - first : 1
  const total = 0.44 * (span / Math.max(4, r * 0.36) + 1)
  return { start, span, first, count, pitch, total }
}
// Keep the emission grid and energy density anchored to the original path.
// A finite lamp can illuminate several runs at once. A point in a gap emits nothing.
export function activeLights(g, lamp, visit) {
  const { start, span, pitch, total } = emission(g, lamp)
  for (let i = 0; i < g.paths.length; i++) {
    const p = g.paths[i]
    for (let shift = 0; shift <= (start + span > g.L ? g.L : 0); shift += g.L) {
      const a = Math.max(p.start, start - shift)
      const b = Math.min(p.end, start + span - shift)
      if (span ? b <= a : b < a) continue
      const first = Math.floor(a / pitch)
      const count = span ? Math.ceil(b / pitch) - first : 1
      visit(p, i, { start: a, span: b - a, pitch, first, count, total: span ? (total * (b - a)) / span : total })
      if (!span) return
    }
  }
}
export function intervals(g, lamp, emit) {
  if (g.source) {
    activeLights(g, lamp, (p, index, { start, span, first, count, pitch, total }) => {
      let j = p.first
      for (let i = 0; i < count; i++) {
        const a = Math.max(start, (first + i) * pitch)
        const b = Math.min(start + span, (first + i + 1) * pitch)
        const s = (a + b) * 0.5
        while (j < p.last && s >= g.segments[j + 1][5]) j++
        emit(j, s, span ? (total * (b - a)) / span : total, p)
      }
    })
    return
  }
  const { start, span, first, count, pitch, total } = emission(g, lamp)
  const L = g.L
  // Never let the midpoint of a moving interval jump between disconnected strokes.
  const cuts = span ? breaks(g.segments) : []
  const paths = g.paths ?? strokes(g.segments)
  let j = 0,
    cut = 0
  for (let i = 0; i < count; i++) {
    let lo = Math.max(start, (first + i) * pitch)
    const limit = Math.min(start + span, (first + i + 1) * pitch)
    if (span && limit <= lo) continue
    while (cut < cuts.length && cuts[cut] <= lo) cut++
    do {
      const hi = Math.min(limit, cuts[cut] ?? Infinity)
      const s = g.closed ? ((lo + hi) * 0.5) % L : (lo + hi) * 0.5
      if (s < g.segments[j][5]) j = 0
      while (j + 1 < g.segments.length && s >= g.segments[j + 1][5]) j++
      const pathIndex = paths.length === 1 ? 0 : span && !g.closed ? cut : paths.findIndex((p) => j <= p.last)
      const path = paths[pathIndex]
      emit(j, s, total * (span ? (hi - lo) / span : 1), path)
      lo = hi
      if (hi === cuts[cut]) cut++
    } while (lo < limit)
  }
}
const clamp = (x) => Math.min(1, Math.max(0, x))
