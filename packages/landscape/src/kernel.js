import { rasterTaper, borderSample } from './profile.js'
export function raster(w, h, pix, shift, flip, segments, pad, paths) {
  let data = new Float32Array(w * h * 4)
  for (let i = 0; i < data.length; i += 4) data[i] = Infinity
  const offsets = new Uint32Array(segments.length)
  paths?.forEach((p, i) => offsets.fill(i, p.first, p.last + 1))
  // A segment farther than nearest + tile diameter cannot win anywhere in this tile.
  const D = new Float64Array(segments.length),
    B = 16,
    span = B * pix
  for (let ty = 0; ty < h; ty += B)
    for (let tx = 0; tx < w; tx += B) {
      let cx = (tx + shift + 7.5) * pix,
        cy = (ty + shift + 7.5) * pix,
        low = Infinity
      for (let j = 0; j < segments.length; j++) {
        let seg = segments[j],
          x = cx - seg[0],
          y = cy - seg[1],
          t = Math.min(1, Math.max(0, (x * seg[2] + y * seg[3]) / (seg[4] * seg[4])))
        let d = (x - seg[2] * t) ** 2 + (y - seg[3] * t) ** 2
        D[j] = d
        low = Math.min(low, d)
      }
      if (low > (pad + span) ** 2) continue
      let threshold = (Math.sqrt(low) + Math.SQRT2 * span) ** 2
      for (let j = 0; j < segments.length; j++) {
        if (D[j] > threshold) continue
        let seg = segments[j],
          a = seg[0],
          b = seg[1],
          dx = seg[2],
          dy = seg[3],
          l = seg[4],
          s = seg[5] + offsets[j],
          il = 1 / l,
          t0 = tx,
          t1 = Math.min(tx + B - 1, w - 1),
          y0 = ty,
          y1 = Math.min(ty + B - 1, h - 1)
        for (let y = y0; y <= y1; y++) {
          let ry = (y + shift) * pix - b,
            k = ((flip ? h - 1 - y : y) * w + t0) * 4
          for (let x = t0; x <= t1; x++, k += 4) {
            let rx = (x + shift) * pix - a,
              t = Math.max(0, Math.min(l, (rx * dx + ry * dy) * il)),
              u = rx - t * dx * il,
              v = ry - t * dy * il,
              d = u * u + v * v
            if (d < Math.abs(data[k])) {
              data[k] = d
              data[k + 1] = s + t
              let sign = dx * ry - dy * rx >= 0 ? 1 : -1
              data[k] = sign * d
              data[k + 2] = sign * u
              data[k + 3] = sign * v
              if (d < 1e-10) {
                data[k + 2] = -dy * il
                data[k + 3] = dx * il
              }
            }
          }
        }
      }
    }
  for (let i = 0; i < data.length; i += 4) {
    let d = Math.sqrt(Math.abs(data[i])),
      s = data[i + 1],
      u = data[i + 2],
      v = data[i + 3]
    if (!Number.isFinite(d)) continue
    if (d > 0.00001) {
      data[i + 2] /= d
      data[i + 3] /= d
    }
    data[i] = data[i] < 0 ? -d : d
  }
  return data
}
export const step = 3
export function solve({ x, y, w, h, items, sag }) {
  const n = w * h,
    H = new Float32Array(n),
    lo = new Float32Array(n),
    pins = new Float32Array(n),
    load = 0.0135 * sag
  let span = 0
  let ceiling = 0
  let pressure
  const contacts = Array(n).fill(null),
    bias = new Float64Array(n),
    mul = new Float64Array(n)
  for (const g of items) {
    ceiling = Math.max(ceiling, g.z)
    if (g.z > 0 && load && (g.outline ?? g).paths?.some((p) => p.loop)) {
      pressure ??= new Float64Array(n).fill(load)
      span = Math.max(span, spanLoads(g, x, y, w, h, pressure, H))
    }
    const { segments, width } = g
    const local = segments.map(([a, b, ...rest]) => [a - x * step, b - y * step, ...rest])
    let left = w,
      top = h,
      right = 0,
      bottom = 0
    const reach = width / 2 + 2.46
    for (const [a, b, u, v] of local) {
      left = Math.min(left, Math.floor((Math.min(a, a + u) - reach) / step))
      top = Math.min(top, Math.floor((Math.min(b, b + v) - reach) / step))
      right = Math.max(right, Math.ceil((Math.max(a, a + u) + reach) / step))
      bottom = Math.max(bottom, Math.ceil((Math.max(b, b + v) + reach) / step))
    }
    left = Math.max(0, left)
    top = Math.max(0, top)
    const tw = Math.min(w - 1, right) - left + 1,
      th = Math.min(h - 1, bottom) - top + 1
    if (tw <= 0 || th <= 0) continue
    for (const a of local) {
      a[0] -= left * step
      a[1] -= top * step
    }
    const sample = {}
    const D = raster(tw, th, step, 0, false, local, reach, g.paths)
    for (let row = 0; row < th; row++)
      for (let col = 0; col < tw; col++) {
        const i = (row + top) * w + col + left
        const localWidth = borderSample(g, D, 4 * (row * tw + col), sample)
        if (!localWidth) continue
        const d = Math.abs(sample.d) - localWidth / 2
        if (d >= 2.46) continue
        const fade = rasterTaper(g, D[4 * (row * tw + col) + 1])
        if (!fade) continue
        const z = g.z * fade
        const q = 16 * (0.82 - d / 3) ** 2
        // Blend the pin's response from free to fully constrained at full depth.
        if (g.z <= 0)
          pins[i] = Math.max(
            pins[i],
            d <= -1 ? (fade === 1 ? Infinity : (4 * fade) / (1 - fade)) : (4 * q * fade) / (4 + q * (1 - fade)),
          )
        else {
          if (d <= -1) lo[i] = Math.max(lo[i], z)
          if (!mul[i]) {
            mul[i] = 1 / (4 + q)
            bias[i] = q * z
          } else (contacts[i] ??= []).push([q, z])
        }
      }
  }
  // Square-grid SOR estimate for large harmonic interiors. Retain the
  // original relaxation on small spans and damp the largest updates.
  const omega = span > 0 ? Math.min(1.96, Math.max(1.79, 2 / (1 + Math.sin(Math.PI / (span + 1))))) : 1.79
  if (!span) ceiling = Infinity
  let err,
    it = 0
  do {
    err = 0
    it++
    for (let j = 1; j < h - 1; j++)
      for (let i = j * w + 1; i < (j + 1) * w - 1; i++) {
        const a = H[i],
          b = H[i - w] + H[i + w] + H[i - 1] + H[i + 1] - (pressure ? pressure[i] : load)
        if (!a && b <= 0 && !mul[i]) continue
        let t = b / (4 + pins[i])
        // Additional contacts only exist where the first support set mul.
        if (!pins[i] && mul[i]) {
          t = Math.max(t, (b + bias[i]) * mul[i])
          if (contacts[i]) for (const [q, z] of contacts[i]) t = Math.max(t, (b + q * z) / (4 + q))
        }
        const next = Math.max(pins[i] ? 0 : lo[i], Math.min(ceiling, a + omega * (t - a)))
        H[i] = next
        err = Math.max(err, Math.abs(a - next))
      }
  } while (err >= 0.0004 && it < 1200)
  const leak = H.some(
    (a, i) => a > load && (i % w === 1 || i % w === w - 2 || Math.floor(i / w) === 1 || Math.floor(i / w) === h - 2),
  )
  return { x, y, w, h, H, it, err, leak }
}
export function zones(items, sag, W, H, full = false) {
  if (!items.some((g) => g.z > 0)) return []
  if (!sag || full) return [{ x: -20, y: -20, w: Math.ceil(W / step) + 41, h: Math.ceil(H / step) + 41, items, sag }]
  const list = []
  for (const g of items) {
    const pad = (g.width / 2 + 2.46) / step + Math.ceil(2 * Math.sqrt(Math.max(0, g.z) / (0.0135 * sag))) + 2
    let x = Infinity,
      y = Infinity,
      r = -Infinity,
      b = -Infinity
    for (const [a, c, u, v] of (g.outline ?? g).segments) {
      x = Math.min(x, a, a + u)
      y = Math.min(y, c, c + v)
      r = Math.max(r, a, a + u)
      b = Math.max(b, c, c + v)
    }
    x = Math.max(-20, Math.floor(x / step - pad))
    y = Math.max(-20, Math.floor(y / step - pad))
    r = Math.min(Math.ceil(W / step) + 20, Math.ceil(r / step + pad))
    b = Math.min(Math.ceil(H / step) + 20, Math.ceil(b / step + pad))
    if (r <= x || b <= y) continue
    const members = [g]
    for (let i = 0; i < list.length;) {
      const a = list[i]
      if (a.r < x || a.b < y || a.x > r || a.y > b) {
        i++
        continue
      }
      x = Math.min(x, a.x)
      y = Math.min(y, a.y)
      r = Math.max(r, a.r)
      b = Math.max(b, a.b)
      members.push(...a.items)
      list.splice(i, 1)
      i = 0
    }
    list.push({ x, y, r, b, items: members })
  }
  return list
    .filter((a) => a.items.some((g) => g.z > 0))
    .map((a) => ({ ...a, w: a.r - a.x + 1, h: a.b - a.y + 1, sag }))
}

// Scan each original loop independently so overlapping interiors form a union.
// The outline selects the unloaded span only. Contacts come from visible strokes.
function spanLoads(g, x, y, w, h, pressure, H) {
  let span = 0
  const { segments, paths } = g.outline ?? g
  for (const p of paths ?? []) {
    if (!p.loop) continue
    const rows = new Map()
    for (let k = p.first; k <= p.last; k++) {
      // Share vertices exactly. Reconstructing the far end as b + v can
      // count a grid-aligned crossing twice after a floating point translation.
      const [a, b] = segments[k]
      const [c, d] = segments[k === p.last ? p.first : k + 1]
      const first = Math.max(1, Math.ceil(Math.min(b, d) / step) - y)
      const stop = Math.min(h - 1, Math.ceil(Math.max(b, d) / step) - y)
      for (let row = first; row < stop; row++) {
        let edges = rows.get(row)
        if (!edges) {
          edges = []
          rows.set(row, edges)
        }
        edges.push((a + (c - a) * (((row + y) * step - b) / (d - b))) / step - x)
      }
    }
    for (const [row, edges] of rows) {
      edges.sort((a, b) => a - b)
      for (let k = 1; k < edges.length; k += 2) {
        const first = row * w + Math.max(1, Math.ceil(edges[k - 1]))
        const stop = row * w + Math.min(w - 1, Math.ceil(edges[k]))
        if (stop <= first) continue
        pressure.fill(0, first, stop)
        span = Math.max(span, stop - first)
        // Warm start only. No fixed interior heights, even on a closed loop.
        for (let i = first; i < stop; i++) H[i] = Math.max(H[i], g.z)
      }
    }
  }
  return span
}
