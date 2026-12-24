import { rasterTaper, borderSample } from './profile.js'
import { step } from './kernel.js'
import { sunVector } from 'virtual:landscape'
import { sources, heights, distances } from './material.js'

export function mountCPU(canvas) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Canvas already has an incompatible context')
  return {
    name: 'CPU',
    lost: () => false,
    draw(fields, items, settings, W, H, debug) {
      ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0)
      paint(ctx, fields, items, settings, debug, W, H)
    },
    dispose() {
      ctx.resetTransform()
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    },
  }
}

function paint(ctx, fields, items, settings, debug, W, H) {
  ctx.clearRect(0, 0, W, H)
  fallback(ctx, fields, items, settings, W, H)
  if (debug)
    for (const { x, y, w, h } of fields) {
      ctx.strokeStyle = '#84eed29c'
      ctx.setLineDash([4, 4])
      ctx.strokeRect(x * step, y * step, (w - 1) * step, (h - 1) * step)
      ctx.setLineDash([])
    }
}

const tile = document.createElement('canvas'),
  t = tile.getContext('2d')
function relief(ctx, { x, y, w, h, H }, sun, angle) {
  const [sx, sy] = sunVector(angle)
  tile.width = w
  tile.height = h
  const image = t.createImageData(w, h),
    p = image.data
  for (let j = 1; j < h - 1; j++)
    for (let i = j * w + 1; i < (j + 1) * w - 1; i++) {
      const a = (((H[i - 1] - H[i + 1]) * sx + (H[i - w] - H[i + w]) * sy) / (2 * step)) * sun
      if (a > 0) p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = 255
      p[i * 4 + 3] = Math.min(190, Math.abs(a) * (a > 0 ? 160 : 325))
    }
  t.putImageData(image, 0, 0)
  ctx.drawImage(tile, (x - 0.5) * step, (y - 0.5) * step, w * step, h * step)
}
const maps = new WeakMap()
function fallback(ctx, fields, items, scene, W, H) {
  const { sun, angle } = scene,
    [sx, sy] = sunVector(angle)
  for (const f of fields) relief(ctx, f, sun, angle)
  const w = ctx.canvas.width,
    h = ctx.canvas.height
  const { tiles } = distances(items, W, H, w, h, Infinity, maps)
  const sample = {}
  const cuts = tiles.filter((_, i) => items[i].z < 0)
  for (const [j, g] of items.entries()) {
    if (g.z < 0) continue
    const { tw, th, x, y, data } = tiles[j]
    tile.width = tw
    tile.height = th
    const im = t.createImageData(tw, th)
    for (let i = 0; i < data.length; i += 4) {
      const localWidth = borderSample(g, data, i, sample),
        d = sample.d,
        edge = Math.abs(Math.abs(d) - localWidth / 2)
      if (!localWidth) continue
      const e = Math.max(0, 1 - edge / Math.max(W / w, g.bevel))
      const v =
        (sample.x * sx + sample.y * sy) * Math.sign(d * g.z) * rasterTaper(g, data[i + 1]) * e * g.edge * sun
      if (v > 0) im.data.fill(255, i, i + 3)
      im.data[i + 3] = Math.min(215, Math.abs(v) * 138)
    }
    t.putImageData(im, 0, 0)
    ctx.save()
    ctx.resetTransform()
    ctx.drawImage(tile, x, y)
    ctx.restore()
  }
  if (cuts.length && sun > 0) grooves(ctx, items, tiles, cuts, W / w, sx, sy, sun)
  const samples = sources(items, heights(fields, W, H))
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < samples.length; i += 16) {
    const [x, y, z, r] = samples.subarray(i, i + 4),
      rgb = Array.from(samples.subarray(i + 8, i + 11), (v) => Math.round(v * 255)).join(',')
    const energy = samples[i + 11]
    const hard = samples[i + 12] === 0
    for (const [radius, strength] of [
      [r * 1.6, scene.bounce * 0.02],
      [r, scene.direct * 0.22],
      [2, 1.8],
    ]) {
      if (!strength) continue
      // Hard lobes are painted in the local normal frame below.
      const gradient = hard ? ctx.createRadialGradient(0, 0, 0, 0, 0, radius) : ctx.createRadialGradient(x, y, 0, x, y, radius)
      gradient.addColorStop(0, 'rgba(' + rgb + ',' + Math.min(1, strength * energy) + ')')
      gradient.addColorStop(1, 'rgba(' + rgb + ',0)')
      ctx.fillStyle = gradient
      if (!hard) ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius)
      else {
        const [nx, ny, back, front] = samples.subarray(i + 4, i + 8)
        ctx.save()
        ctx.transform(nx, ny, -ny, nx, x, y)
        ctx.globalAlpha = back
        ctx.fillRect(-radius, -radius, radius, 2 * radius)
        ctx.globalAlpha = front
        ctx.fillRect(0, -radius, radius, 2 * radius)
        ctx.restore()
      }
    }
  }
  ctx.restore()
}

// Compose the signed union before painting any wall. Retain one row of
// intermediate data so the software fallback needs no second full-size map.
function grooves(ctx, items, tiles, cuts, pixel, sx, sy, sun) {
  const sample = {}
  const x = Math.min(...cuts.map((a) => a.x)),
    y = Math.min(...cuts.map((a) => a.y))
  const w = Math.max(...cuts.map((a) => a.x + a.tw)) - x,
    h = Math.max(...cuts.map((a) => a.y + a.th)) - y
  const aa = 1.12 * pixel
  const cut = new Float64Array(w),
    lip = new Float64Array(w),
    wall = new Float64Array(w),
    depth = new Float64Array(w),
    width = new Float64Array(w)
  tile.width = w
  tile.height = h
  const im = t.createImageData(w, h)
  for (let row = 0; row < h; row++) {
    cut.fill(Infinity)
    depth.fill(0)
    wall.fill(0)
    for (const [j, g] of items.entries()) {
      if (g.z >= 0) continue
      const a = tiles[j],
        local = row + y - a.y
      if (local < 0 || local >= a.th) continue
      for (let col = 0; col < a.tw; col++) {
        const i = col + a.x - x,
          k = 4 * (local * a.tw + col),
          localWidth = borderSample(g, a.data, k, sample),
          sd = sample.d,
          d = Math.abs(sd) - localWidth / 2
        if (!localWidth) continue
        if (d > Math.max(aa, g.bevel)) continue
        const z = -g.z * rasterTaper(g, a.data[k + 1])
        if (!z) continue
        const floor = z * Math.min(1, Math.max(0, 0.5 - d / aa))
        if (floor > depth[i] || (floor === depth[i] && localWidth > width[i])) {
          depth[i] = floor
          width[i] = localWidth
        }
        if (d > cut[i] || (d === cut[i] && z <= lip[i])) continue
        cut[i] = d
        lip[i] = z
        const face = -(sample.x * sx + sample.y * sy) * Math.sign(sd)
        wall[i] =
          face *
          (Math.max(0, 1 - Math.abs(d) / aa) * Math.min(1, z * 0.6) +
            g.edge * Math.max(0, 1 - Math.abs(d) / Math.max(aa, g.bevel)) * Math.min(1, z * 0.23))
      }
    }
    for (let i = 0; i < w; i++) {
      const k = 4 * (row * w + i),
        z = depth[i],
        b = width[i]
      let alpha = Math.min(215, Math.abs(wall[i]) * 138 * sun)
      if (wall[i] > 0) im.data.fill(255, k, k + 3)
      else if (z > 0) {
        const sky = b / (Math.sqrt(b * b + z * z) + z)
        const u = Math.min(1, Math.max(0, -cut[i] / Math.min(b * 0.5, z)))
        const contact = 1 - u * u * (3 - 2 * u)
        alpha += ((255 - alpha) * (1 - sky * (1 - (contact * z) / (b + z))) * sun) / (1 + sun)
      }
      im.data[k + 3] = alpha
    }
  }
  t.putImageData(im, 0, 0)
  ctx.save()
  ctx.resetTransform()
  ctx.drawImage(tile, x, y)
  ctx.restore()
}
