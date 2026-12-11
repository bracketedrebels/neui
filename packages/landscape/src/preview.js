import { flatCloth, transparentFrame } from './overlay.js'
import { clothAlbedo, clamp, irradianceSegments, sourceArc, sourceRadius, sourceTracks } from './scene.js'
import { detailStrips, horizon, makeTerrain, sample, smoothStep } from './preview-terrain.js'

// The browser can deny WebGL before a single shader runs. The lab still uses
// the DOM contact, prepared glyph, two optical tracks and composed cloth height.
function keyLight(f, angle, parent, strip) {
  const rad = (angle * Math.PI) / 180,
    dx = Math.sin(rad),
    dy = -Math.cos(rad)
  const slopes = [0.32, 0.54, 0.79],
    spread = [0.12, 0.12, 0.14]
  const weights = [0.3, 0.4, 0.3].map((w, j) => (3.38 * w) / Math.sqrt(1 + slopes[j] ** 2))
  const flat = weights.reduce((sum, weight, i) => sum + weight * slopes[i], 0)
  const result = new Float32Array(f.z.length)
  const x0 = strip ? (strip.left - strip.x) * strip.scale : 0,
    x1 = strip ? (strip.right - strip.x) * strip.scale : f.width
  const y0 = strip ? (strip.top - strip.y) * strip.scale : 0,
    y1 = strip ? (strip.bottom - strip.y) * strip.scale : f.height
  for (let row = y0; row < y1; row++) {
    const y = (row + 0.5) / f.sy
    for (let col = x0; col < x1; col++) {
      const x = (col + 0.5) / f.sx,
        i = row * f.width + col,
        z = f.z[i]
      if (f.noReceive?.[i]) {
        result[i] = flat
        continue
      }
      const azimuth = f.nx[i] * dx + f.ny[i] * dy
      let reach = (f.highest - z) / 0.2
      let exit = Infinity
      if (strip) {
        const exitX = dx > 0 ? (f.width / f.sx - x) / dx : dx < 0 ? -x / dx : Infinity
        const exitY = dy > 0 ? (f.height / f.sy - y) / dy : dy < 0 ? -y / dy : Infinity
        exit = Math.min(exitX, exitY)
        reach = Math.min(reach, exit)
      }
      let obstruction = horizon(f, x, y, z, dx, dy, reach, 0.2, 0.93)
      if (parent && obstruction < 0.93 && exit < (parent.highest - z) / 0.2) {
        // Continue beyond the strip so a distant figure can still cast a shadow.
        obstruction = horizon(parent, x + strip.ox, y + strip.oy, z, dx, dy,
          (parent.highest - z) / 0.2, obstruction, 0.93, exit)
      }
      let energy = 0
      for (let j = 0; j < 3; j++)
        energy +=
          weights[j] *
          Math.max(0, azimuth + f.nz[i] * slopes[j]) *
          smoothStep(-spread[j], spread[j], slopes[j] - obstruction)
      result[i] = energy
    }
  }
  return result
}

function mount(f, actor, id, x, y) {
  const up = sample(f, f.up, x, y),
    down = sample(f, f.down, x, y)
  if (actor.e === 0) return [up - down, 1]
  const raised = actor.e > 0,
    index = clamp(Math.floor(y * f.sy), 0, f.height - 1) * f.width + clamp(Math.floor(x * f.sx), 0, f.width - 1)
  const own = (raised ? f.upOwner : f.downOwner)[index] === id
  return [
    actor.e + (raised ? -down : up),
    own ? 1 : 1 - smoothStep(0.65, 2.4, (raised ? up : down) - Math.abs(actor.e)),
  ]
}

// Keep an exact receiver on facets that a regularly spaced grid would miss.
function receivers(f) {
  const pitch = Math.max(2, Math.ceil(Math.sqrt(f.z.length / 30000)))
  const cols = Math.ceil((f.width - 1) / pitch) + 1,
    rows = Math.ceil((f.height - 1) / pitch) + 1
  const pixels = [],
    exact = new Int32Array(f.z.length).fill(-1)
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++)
      pixels.push(Math.min(y * pitch, f.height - 1) * f.width + Math.min(x * pitch, f.width - 1))
  const weights = new Float32Array(f.z.length * 4)
  for (let y = 0; y < f.height; y++) {
    const row = Math.floor(y / pitch),
      y0 = row * pitch
    const ty = (y - y0) / Math.max(1, Math.min(pitch, f.height - 1 - y0))
    for (let x = 0; x < f.width; x++) {
      const col = Math.floor(x / pitch),
        i = y * f.width + x,
        cell = row * cols + col
      const tx = (x - col * pitch) / Math.max(1, Math.min(pitch, f.width - 1 - col * pitch))
      let sum = 0
      for (let j = 0; j < 4; j++) {
        const c = cell + (j & 1 && col + 1 < cols ? 1 : 0) + (j > 1 && row + 1 < rows ? cols : 0)
        const p = pixels[c]
        const diff = Math.abs(f.z[i] - f.z[p]) + 6 * (1 - f.nx[i] * f.nx[p] - f.ny[i] * f.ny[p] - f.nz[i] * f.nz[p])
        const bilinear = (j & 1 ? tx : 1 - tx) * (j > 1 ? ty : 1 - ty)
        const w = bilinear / (1 + 12 * diff * diff)
        weights[4 * i + j] = w
        sum += w
      }
      if (sum < 0.45) {
        exact[i] = pixels.length
        pixels.push(i)
      } else {
        for (let j = 0; j < 4; j++) weights[4 * i + j] /= sum
      }
    }
  }
  return { pitch, cols, rows, pixels, weights, exact }
}

function filament(f, actor, id, edges, radius, parent, strip) {
  let mask
  const aa = 0.65 / Math.min(f.sx, f.sy)
  const pad = radius + aa
  for (const { a, b } of edges) {
    const ax = a[0] + actor.x,
      ay = a[1] + actor.y,
      bx = b[0] + actor.x,
      by = b[1] + actor.y
    const dx = bx - ax,
      dy = by - ay,
      inv = 1 / Math.max(0.00001, dx * dx + dy * dy)
    const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - pad) * f.sx))
    const y0 = Math.max(0, Math.floor((Math.min(ay, by) - pad) * f.sy))
    const x1 = Math.min(f.width, Math.ceil((Math.max(ax, bx) + pad) * f.sx))
    const y1 = Math.min(f.height, Math.ceil((Math.max(ay, by) + pad) * f.sy))
    if (x1 <= x0 || y1 <= y0) continue
    mask ??= new Uint8Array(f.z.length)
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const px = (x + 0.5) / f.sx,
          py = (y + 0.5) / f.sy
        const t = clamp(((px - ax) * dx + (py - ay) * dy) * inv, 0, 1),
          qx = ax + dx * t,
          qy = ay + dy * t
        const dist = Math.hypot(px - qx, py - qy)
        if (dist >= pad) continue
        const outside = parent && (qx < 0 || qy < 0 || qx * f.sx >= f.width || qy * f.sy >= f.height)
        const [seat, exposure] = outside
          ? mount(parent, actor, id, qx + strip.ox, qy + strip.oy)
          : mount(f, actor, id, qx, qy)
        const i = y * f.width + x
        const coverage =
          (smoothStep(-aa, aa, radius - dist) - smoothStep(-aa, aa, -radius - dist)) *
          exposure *
          (1 - smoothStep(radius, radius + 0.8, f.z[i] - seat))
        mask[i] = Math.max(mask[i], Math.round(255 * coverage))
      }
  }
  return mask
}

function lampMap(f, strips, grid, actor, id, track, source, radius) {
  const arc = sourceArc(track, source)
  const mask = filament(f, actor, id, arc.edges, radius) ?? new Uint8Array(f.z.length)
  for (const strip of strips) {
    const shifted = { ...actor, x: actor.x - strip.ox, y: actor.y - strip.oy }
    const fine = filament(strip.terrain, shifted, id, arc.edges, radius, f, strip)
    if (fine) resolveStrip(f.width, mask, strip, fine)
  }
  const values = new Float32Array(grid.pixels.length),
    parts = irradianceSegments(actor, arc)
  const reach = 100 + 77 * Math.sqrt(source.power),
    soft2 = (15 + 2 * radius) ** 2
  const directed = smoothStep(0, 6 * radius, arc.length) * smoothStep(0, 3, Math.abs(actor.e))
  const orientation = Math.sign(actor.e)
  for (let k = 0; k < parts.length; k += 7) {
    const ax = parts[k],
      ay = parts[k + 1],
      dx = parts[k + 2] - ax,
      dy = parts[k + 3] - ay
    const cx = parts[k + 4],
      cy = parts[k + 5],
      length = Math.hypot(dx, dy)
    const energy = source.power * 6900 * parts[k + 6]
    function node(t) {
      const x = ax + dx * t + 4 * t * (1 - t) * cx,
        y = ay + dy * t + 4 * t * (1 - t) * cy
      const [z, exposed] = mount(f, actor, id, x, y)
      const tx = dx + 4 * (1 - 2 * t) * cx,
        ty = dy + 4 * (1 - 2 * t) * cy
      const inv = orientation / Math.max(0.00001, Math.hypot(tx, ty))
      return { x, y, z: z + radius, exposed, ox: ty * inv, oy: -tx * inv }
    }
    const mid = node(0.5)
    const count = Math.max(1, Math.ceil(length / 3))
    const near = Array.from({ length: count }, (_, j) => node((j + 0.5) / count))
    function incident(q, x, y, i) {
      const vx = q.x - x,
        vy = q.y - y,
        vz = q.z - f.z[i]
      const dot = vx * f.nx[i] + vy * f.ny[i] + vz * f.nz[i]
      if (dot <= 0 || q.exposed <= 0) return 0
      const horizontal = Math.sqrt(vx * vx + vy * vy),
        d2 = horizontal ** 2 + vz ** 2
      if (horizontal >= reach) return 0
      const inv = 1 / Math.sqrt(Math.max(0.00001, d2))
      const above = Math.max(0, vz) * inv,
        side = (vx * q.ox + vy * q.oy) * inv
      let aperture = smoothStep(-0.3, 0.26, above - side)
      if (track.sharedLip) aperture = (aperture + smoothStep(-0.3, 0.26, above + side)) / 2
      let flux =
        (energy *
          dot *
          inv *
          q.exposed *
          (1 + directed * (aperture - 1)) *
          (1 - smoothStep(0.73 * reach, reach, horizontal))) /
        (d2 + soft2)
      if (horizontal > 1.3 && flux > 0.0002 && Math.min(f.z[i], q.z - radius) < f.highest - 0.015) {
        const slope = vz / horizontal,
          spread = radius / horizontal,
          low = slope - spread
        const distance = low > 0 ? Math.min(horizontal - 0.55, (f.highest - f.z[i]) / low) : horizontal - 0.55
        const obstruction = horizon(f, x, y, f.z[i], vx / horizontal, vy / horizontal, distance, low, slope + spread)
        flux *= smoothStep(-spread, spread, slope - obstruction)
      }
      return flux
    }
    const extent = reach + length / 2
    for (let j = 0; j < grid.pixels.length; j++) {
      const i = grid.pixels[j],
        x = ((i % f.width) + 0.5) / f.sx,
        y = (Math.floor(i / f.width) + 0.5) / f.sy
      const vx = mid.x - x,
        vy = mid.y - y
      if (Math.abs(vx) > extent || Math.abs(vy) > extent || vx * vx + vy * vy > extent ** 2) continue
      if (count === 1 || vx * vx + vy * vy > 3 * length * length) {
        values[j] += incident(mid, x, y, i)
      } else {
        let sum = 0
        for (const q of near) sum += incident(q, x, y, i)
        values[j] += sum / count
      }
    }
  }
  return { mask, values }
}

const srgb = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)

function compose(f, grid, key, keyPower, lamps, light, display) {
  const albedo = light ? clothAlbedo.light : clothAlbedo.dark
  const rgba = new Uint8ClampedArray(f.z.length * 4)
  if (!lamps.length) {
    for (let i = 0; i < f.z.length; i++) {
      const energy = key ? key[i] * keyPower : 0
      for (let c = 0; c < 3; c++) rgba[4 * i + c] = display[Math.round((1 - Math.exp(-energy * albedo[c])) * 16384)]
      rgba[4 * i + 3] = 255
    }
    return rgba
  }
  const { pitch, cols, rows, exact, weights } = grid
  for (let i = 0; i < f.z.length; i++) {
    const x = Math.floor((i % f.width) / pitch),
      y = Math.floor(Math.floor(i / f.width) / pitch)
    const p0 = y * cols + x,
      p1 = p0 + Number(x + 1 < cols),
      off = y + 1 < rows ? cols : 0,
      k = 4 * i
    let r = key ? key[i] * keyPower : 0,
      g = r,
      b = r,
      tr = 1,
      tg = 1,
      tb = 1
    for (const { values, mask, tint, hot } of lamps) {
      const e = f.noReceive?.[i] ? 0 :
        exact[i] >= 0
          ? values[exact[i]]
          : weights[k] * values[p0] +
            weights[k + 1] * values[p1] +
            weights[k + 2] * values[p0 + off] +
            weights[k + 3] * values[p1 + off]
      r += e * tint[0]
      g += e * tint[1]
      b += e * tint[2]
      const core = mask[i] / 255
      tr *= 1 - core * hot[0]
      tg *= 1 - core * hot[1]
      tb *= 1 - core * hot[2]
    }
    rgba[k] = display[Math.round((1 - Math.exp(-r * albedo[0]) * tr) * 16384)]
    rgba[k + 1] = display[Math.round((1 - Math.exp(-g * albedo[1]) * tg) * 16384)]
    rgba[k + 2] = display[Math.round((1 - Math.exp(-b * albedo[2]) * tb) * 16384)]
    rgba[k + 3] = 255
  }
  return rgba
}

function resolveStrip(width, output, strip, samples) {
  const { left, top, right, bottom, x, y, scale, terrain } = strip
  for (let row = top; row < bottom; row++) {
    for (let col = left; col < right; col++) {
      const first = (row - y) * scale * terrain.width + (col - x) * scale
      let sum = 0
      for (let dy = 0; dy < scale; dy++) {
        const pos = first + dy * terrain.width
        for (let dx = 0; dx < scale; dx++) sum += samples[pos + dx]
      }
      output[row * width + col] = sum / (scale * scale)
    }
  }
}

export function createPreview(material) {
  const display = Uint8ClampedArray.from({ length: 16385 }, (_, i) => srgb(i / 16384) * 255)
  let previous, terrain, strips, grid, lighting, lastAngle, slots, tracks
  return ({ actors, w, h, angle, keyPower, light, dpr, overlay }) => {
    const ratio = Math.min(dpr, 1.5, Math.sqrt(400000 / (w * h)))
    const width = Math.max(1, Math.round(w * ratio)),
      height = Math.max(1, Math.round(h * ratio))
    const geometry = JSON.stringify([w, h, width, height, actors.map(({ sources, ...shape }) => shape)])
    const scene = actors.map((a) => ({ ...a, glyph: material.glyphs[a.glyph] }))
    if (previous !== geometry) {
      terrain = makeTerrain(scene, material, width, height, w, h, true)
      strips = detailStrips(terrain, scene, material)
      grid = undefined
      tracks = []
      slots = []
      lighting = undefined
      previous = geometry
    }
    if (keyPower > 0 && (!lighting || angle !== lastAngle)) {
      lighting = keyLight(terrain, angle)
      for (const strip of strips)
        resolveStrip(width, lighting, strip, keyLight(strip.terrain, angle, terrain, strip))
      lastAngle = angle
    }
    const lamps = []
    scene.forEach((a, id) =>
      a.sources.forEach((source, j) => {
        if (source.power <= 0) return
        const radius = sourceRadius(a, source)
        if (radius === 0) return
        tracks[id] ??= sourceTracks(a, material)
        const slot = 2 * id + j, track = tracks[id][j]
        if (!track) return
        grid ??= receivers(terrain)
        const signature = [source.length === 1 ? 0 : source.at, source.length, source.power, radius].join('/')
        if (slots[slot]?.signature !== signature)
          slots[slot] = { signature, ...lampMap(terrain, strips, grid, a, id + 1, track, source, radius) }
        const tint = source.color.map(linear),
          hot = tint.map((v) => 1 - Math.exp(-3.2 * source.power * v))
        lamps.push({ ...slots[slot], tint, hot })
      }),
    )
    const rgba = compose(terrain, grid, lighting, keyPower, lamps, light, display)
    if (overlay) transparentFrame(rgba, flatCloth(light, keyPower))
    return { width, height, rgba }
  }
}
