import { glowClip } from './boxes.js'
import { rasterTaper } from './profile.js'
import { step } from './kernel.js'
import { paintStrips, shade, wallLight } from './strips.js'
import { sunVector } from 'virtual:landscape'
import { sources, heights, distances } from './material.js'

export function paint(ctx, fields, items, settings, debug, gpu, W, H) {
  ctx.clearRect(0, 0, W, H)
  ;(gpu || fallback)(ctx, fields, items, settings, W, H)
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
  if (!fields.length && paintStrips(ctx, items, W / w, sx, sy, sun)) {
    // Recesses have no displaced surface that could occlude a source.
    return lights(ctx, items, scene, {})
  }
  const { tiles } = distances(items, W, H, w, h, Infinity, maps)
  const cuts = tiles.filter((_, i) => items[i].z < 0)
  for (const [j, g] of items.entries()) {
    if (g.z < 0) continue
    const { tw, th, x, y, data } = tiles[j]
    tile.width = tw
    tile.height = th
    const im = t.createImageData(tw, th)
    for (let i = 0; i < data.length; i += 4) {
      const d = data[i],
        edge = Math.abs(Math.abs(d) - g.width / 2)
      const e = Math.max(0, 1 - edge / Math.max(W / w, g.bevel))
      const v =
        (data[i + 2] * sx + data[i + 3] * sy) * Math.sign(d * g.z) * rasterTaper(g, data[i + 1]) * e * g.edge * sun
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
  lights(ctx, items, scene, heights(fields, W, H))
}

function lights(ctx, items, scene, field) {
  const samples = sources(items, field)
  const clip = glowClip(items)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  if (clip) {
    ctx.save()
    const [x, y, hx, hy] = clip.rect
    const path = new Path2D()
    path.roundRect(x - hx, y - hy, 2 * hx, 2 * hy, clip.radii)
    ctx.clip(path)
  }
  for (let i = 0; i < samples.length; i += 16) {
    const [x, y, , r, nx, ny, back, front] = samples.subarray(i, i + 8)
    // At zero softness the normal divides a sample into two half discs.
    const hard = samples[i + 12] === 0
    if (hard) {
      ctx.save()
      ctx.transform(nx, ny, -ny, nx, x, y)
    }
    for (const [radius, strength] of [
      [r * 1.6, scene.bounce * 0.02],
      [r, scene.direct * 0.22],
    ]) {
      if (!strength) continue
      if (hard) {
        disc(i, 0, 0, radius, strength)
        ctx.globalAlpha = back
        if (back) ctx.fillRect(-radius, -radius, radius, 2 * radius)
        ctx.globalAlpha = front
        if (front) ctx.fillRect(0, -radius, radius, 2 * radius)
      } else {
        disc(i, x, y, radius, strength)
        ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius)
      }
    }
    if (hard) ctx.restore()
  }
  if (clip) ctx.restore()
  // Keep the filament visible from either side, as in the GPU pass.
  for (let i = 0; i < samples.length; i += 16) {
    const x = samples[i], y = samples[i + 1]
    disc(i, x, y, 2, 1.8)
    ctx.fillRect(x - 2, y - 2, 4, 4)
  }
  ctx.restore()

  function disc(i, x, y, radius, strength) {
    const rgb = Array.from(samples.subarray(i + 8, i + 11), (v) => Math.round(v * 255)).join(',')
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius)
    gradient.addColorStop(0, 'rgba(' + rgb + ',' + Math.min(1, strength * samples[i + 11]) + ')')
    gradient.addColorStop(1, 'rgba(' + rgb + ',0)')
    ctx.fillStyle = gradient
  }
}

// Compose the signed union before painting any wall. Retain one row of
// intermediate data so the software fallback needs no second full-size map.
function grooves(ctx, items, tiles, cuts, pixel, sx, sy, sun) {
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
          sd = a.data[k],
          d = Math.abs(sd) - g.width / 2
        if (d > Math.max(aa, g.bevel)) continue
        const z = -g.z * rasterTaper(g, a.data[k + 1])
        if (!z) continue
        const floor = z * Math.min(1, Math.max(0, 0.5 - d / aa))
        if (floor > depth[i] || (floor === depth[i] && g.width > width[i])) {
          depth[i] = floor
          width[i] = g.width
        }
        if (d > cut[i] || (d === cut[i] && z <= lip[i])) continue
        cut[i] = d
        lip[i] = z
        const face = -(a.data[k + 2] * sx + a.data[k + 3] * sy) * Math.sign(sd)
        wall[i] = wallLight(face, d, z, aa, g)
      }
    }
    for (let i = 0; i < w; i++) shade(im.data, 4 * (row * w + i), wall[i], sun, depth[i], width[i], cut[i])
  }
  t.putImageData(im, 0, 0)
  ctx.save()
  ctx.resetTransform()
  ctx.drawImage(tile, x, y)
  ctx.restore()
}
