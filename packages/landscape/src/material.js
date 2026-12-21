import { strokes, breaks } from './rays.js'
import { taper } from './profile.js'
import { raster, step } from './kernel.js'
const clamp = (x) => Math.min(1, Math.max(0, x))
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
    const pad = Math.ceil(g.width / 2 + Math.max(10, g.bevel, ...g.lamps.map((a) => Math.abs(a.offset) + 6)))
    const x = Math.max(0, Math.floor((l - pad) / pix)),
      y = Math.max(0, Math.floor((t - pad) / pix))
    const tw = Math.max(1, Math.min(w, Math.ceil((r + pad) / pix)) - x),
      th = Math.max(1, Math.min(h, Math.ceil((b + pad) / pix)) - y)
    const key = JSON.stringify([g.geomKey, pix, tw, th, x, y, pad])
    let tile = cache.get(g.el)
    if (tile?.key !== key) {
      const local = g.segments.map(([a, b, ...rest]) => [a - x * pix, b - y * pix, ...rest])
      const data = raster(tw, th, pix, 0.5, false, local, pad, g.paths)
      for (let i = 0; i < data.length; i += 4) if (!Number.isFinite(data[i])) data[i] = pad + 10
      tile = { key, data }
      cache.set(g.el, tile)
    }
    tiles.push({ x, y, tw, th, data: tile.data })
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
export function sources(items, field, withRays = false) {
  const samples = []
  const { data, w, h } = field
  for (const g of items)
    for (const lamp of g.lamps) {
      const { power, r, at, len, color, offset, soft } = lamp,
        L = g.L
      if (!power) continue
      const n = Math.min(1800, Math.ceil(L / Math.max(1.8, Math.min(g.z < 0 && g.end ? 3 : 5, r * 0.14)))),
        pitch = L / n
      const start = g.closed && len === 1 ? 0 : at * L,
        span = Math.max(0, g.closed ? len * L : Math.min(len * L, L - start))
      const first = Math.floor(start / pitch),
        count = span ? Math.ceil((start + span) / pitch) - first : 1
      const total = 0.44 * power * (span / Math.max(4, r * 0.36) + 1)
      // Never let the midpoint of a moving interval jump between disconnected strokes.
      const cuts = span ? breaks(g.segments) : []
      const paths = g.paths ?? strokes(g.segments)
      const spill = withRays && g.z < 0 && g.end > 0 && !g.closed ? new Float32Array(paths.length * 2) : null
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
          const [a, b, u, v, d, k] = g.segments[j],
            t = (s - k) / d
          const x = a + u * t,
            y = b + v * t,
            nx = -v / d,
            ny = u / d
          const pathIndex = paths.length === 1 ? 0 : span && !g.closed ? cut : paths.findIndex((p) => j <= p.last)
          const path = paths[pathIndex]
          const fade = taper(g, s, path),
            z = g.z * fade
          let energy = total * fade * (span ? (hi - lo) / span : 1)
          if (items.length > 1 && g.z > 0) {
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
          if (spill && path) {
            // Gather only active light from this stroke. Attenuate by distance and alignment
            // so that a turn upstream cannot feed a straight outlet at full strength.
            const reach = Math.min(r * 0.5, Math.max(6, g.width * 3))
            for (let side = 0; side < 2; side++) {
              const dir = side ? path.rightDir : path.leftDir
              // Whole-path taper only opens the first and last free tips.
              if (!dir || (g.whole && pathIndex !== (side ? paths.length - 1 : 0))) continue
              const distance = side ? path.end - s : s - path.start
              if (distance > reach * 4) continue
              const alignment = Math.max(0, (side ? 1 : -1) * (dir[0] * ny - dir[1] * nx))
              const weight = Math.exp(-distance / reach) * alignment ** 4
              spill[2 * pathIndex + side] += energy * weight
            }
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
            clamp(-z / Math.max(1, g.width / 2)),
            g.width / 2,
            offset,
          )
          lo = hi
          if (hi === cuts[cut]) cut++
        } while (lo < limit)
      }
      if (spill)
        spill.forEach((flux, index) => {
          if (!flux) return
          const p = paths[index >> 1],
            right = index % 2
          const dir = right ? p.rightDir : p.leftDir,
            sign = right ? 1 : -1
          // Match the exact cap normal used by the filament. Keep the smoother
          // secant direction for the outgoing lobe on noisy skeleton paths.
          const tip = right ? p.b : p.a
          const [, , dx, dy, length] = g.segments[right ? p.last : p.first]
          const depth = clamp(-g.z / Math.max(1, g.width / 2))
          const release = 1.5 * (1 - Math.exp(-g.end / 3))
          samples.push(
            tip[0] - (offset * dy) / length,
            tip[1] + (offset * dx) / length,
            0, // Light has reached the opening at the membrane plane.
            r,
            -sign * dir[1],
            sign * dir[0],
            // Escaping light follows the tangent. Preserve total flow without
            // carrying the transverse in/out discontinuity down the beam.
            (lamp.in + lamp.out) / 2,
            (lamp.in + lamp.out) / 2,
            ...color,
            flux * depth * release,
            soft,
            -1,
            g.width / 2,
            sign,
          )
        })
    }
  return new Float32Array(samples)
}
