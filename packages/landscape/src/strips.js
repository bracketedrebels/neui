import { grooveBox } from './boxes.js'

/** Draw disjoint recessed frames directly in device pixels. Leave intersecting cuts to the union pass. */
export function paintStrips(ctx, items, pixel, sx, sy, sun) {
  // Bound the pairwise overlap check for large, arbitrary scenes.
  if (items.length > 24) return false
  const aa = 1.12 * pixel
  const frames = []
  for (const g of items) {
    const box = grooveBox(g)
    if (!box) return false
    const [cx, cy, hx, hy, r, a, b, corner, endRadius = r] = box
    const reach = g.width / 2 + Math.max(aa, g.bevel)
    // The opening must see only the top line and its own end caps.
    if (reach + pixel >= Math.min(hx, hy) || ((corner || b > a) && reach >= endRadius)) return false
    const left = Math.floor((cx - hx - reach) / pixel)
    const right = Math.ceil((cx + hx + reach) / pixel)
    const top = Math.floor((cy - hy - reach) / pixel)
    const bottom = Math.ceil((cy + hy + reach) / pixel)
    if (frames.some(f => f.right > left && f.left < right && f.bottom > top && f.top < bottom)) return false
    frames.push({ left, right, top, bottom, box, g, reach })
  }
  if (sun > 0) for (const frame of frames) paintFrame(ctx, frame, pixel, sx, sy, sun)
  return true
}

/** Directional wall response shared with the arbitrary-path rasterizer. */
export function wallLight(face, d, z, aa, g) {
  return face * (Math.max(0, 1 - Math.abs(d) / aa) * Math.min(1, z * 0.6) +
    g.edge * Math.max(0, 1 - Math.abs(d) / Math.max(aa, g.bevel)) * Math.min(1, z * 0.23))
}

/** Composite the exposed wall and shade its floor once. */
export function shade(data, k, wall, sun, z, b, d) {
  let alpha = Math.min(215, Math.abs(wall) * 138 * sun)
  if (wall > 0) data.fill(255, k, k + 3)
  else if (z > 0) {
    const sky = b / (Math.sqrt(b * b + z * z) + z)
    const u = Math.min(1, Math.max(0, -d / Math.min(b * 0.5, z)))
    const contact = 1 - u * u * (3 - 2 * u)
    alpha += ((255 - alpha) * (1 - sky * (1 - (contact * z) / (b + z))) * sun) / (1 + sun)
  }
  data[k + 3] = alpha
}

function paintFrame(ctx, { left, right, top, bottom, box, g, reach }, pixel, sx, sy, sun) {
  const [cx, cy, hx, hy, r, a, b, corner, endRadius] = box
  const aa = 1.12 * pixel
  // Only the four corner squares need more than a wall-width strip.
  const from = Math.ceil((cy - hy + r + reach) / pixel)
  const to = Math.max(from, Math.floor((cy + hy - r - reach) / pixel))
  const start = Math.ceil((cx - hx + Math.max(r, reach)) / pixel)
  const end = Math.floor((cx + hx - Math.max(r, reach)) / pixel)
  const upper = Math.ceil((cy - hy + reach) / pixel)
  const lower = Math.floor((cy + hy - reach) / pixel)
  strip(left, top, right, upper)
  strip(left, lower, right, bottom)
  for (const [x, u] of [[left, start], [Math.max(end, start), right]]) {
    strip(x, upper, u, Math.min(from, lower))
    strip(x, to, u, lower)
  }
  strip(left, from, Math.ceil((cx - hx + reach) / pixel), to)
  strip(Math.floor((cx + hx - reach) / pixel), from, right, to)

  function strip(x, y, endX, endY) {
    x = Math.max(0, x)
    y = Math.max(0, y)
    endX = Math.min(ctx.canvas.width, endX)
    endY = Math.min(ctx.canvas.height, endY)
    if (x >= endX || y >= endY) return
    const image = ctx.createImageData(endX - x, endY - y)
    let k = 0
    for (let j = y; j < endY; j++) {
      const dy = (j + 0.5) * pixel - cy
      const vy = Math.abs(dy) - hy
      for (let i = x; i < endX; i++, k += 4) {
        const px = (i + 0.5) * pixel, dx = px - cx
        let radius = r
        if (corner) {
          if (dx < 0 && dy < 0) radius = 0
          else if (dx >= 0 && dy >= 0) radius = endRadius
        }
        const qx = Math.abs(dx) - hx + radius, qy = vy + radius
        let ux = Math.sign(dx) * Math.max(qx, 0), uy = Math.sign(dy) * Math.max(qy, 0)
        let inside = Math.min(0, Math.max(qx, qy)) - radius
        if (corner && dx + hx < a && dy + hy < b) {
          const x = dx + hx, y = dy + hy
          const top = (x - a) ** 2 + y ** 2 < x ** 2 + (y - b) ** 2
          ux = top ? x - a : x
          uy = top ? y : y - b
          inside = 0
        } else if (!corner && dy < 0 && px > a && px < b) {
          ux = px - (px - a < b - px ? a : b)
          uy = dy + hy
          inside = 0
        }
        const length = Math.sqrt(ux * ux + uy * uy)
        const sd = length + inside
        if (Math.abs(sd) > reach) continue
        const normal = length ? (ux * sx + uy * sy) / length : qx > qy ? sx * Math.sign(dx) : sy * Math.sign(dy)
        const d = Math.abs(sd) - g.width / 2
        const wall = wallLight(-normal * Math.sign(sd), d, -g.z, aa, g)
        const depth = -g.z * Math.min(1, Math.max(0, 0.5 - d / aa))
        shade(image.data, k, wall, sun, depth, g.width, d)
      }
    }
    ctx.putImageData(image, x, y)
  }
}
