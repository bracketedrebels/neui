import { cornerExponent, cornerNorm, roundedBox } from './geometry.js'
import { clamp, dimensions, glyphDistance } from './scene.js'

export function smoothStep(lo, hi, value) {
  const t = clamp((value - lo) / (hi - lo), 0, 1)
  return t * t * (3 - 2 * t)
}

function distanceToBox(box, x, y, exponent) {
  x -= box.x
  y -= box.y
  const side = box.radii[y < 0 ? (x < 0 ? 0 : 1) : x < 0 ? 3 : 2]
  const qx = Math.abs(x) - box.w / 2,
    qy = Math.abs(y) - box.h / 2
  const [rx, ry] = side
  if (rx > 0.01 && ry > 0.01 && qx >= -rx && qy >= -ry) {
    const vx = 1 + qx / rx,
      vy = 1 + qy / ry
    const n = cornerNorm(vx, vy, exponent)
    if (n < 0.00001) return -Math.min(rx, ry)
    const ux = vx / n,
      uy = vy / n
    const gx = (exponent === 2 ? ux : ux ** (exponent - 1)) / rx,
      gy = (exponent === 2 ? uy : uy ** (exponent - 1)) / ry
    return (n - 1) / Math.max(0.00001, Math.sqrt(gx * gx + gy * gy))
  }
  return Math.sqrt(Math.max(0, qx) ** 2 + Math.max(0, qy) ** 2) + Math.min(Math.max(qx, qy), 0)
}

// Smooth face of a filled DOM box. The corner ratio exchanges two straight
// edges for their CSS superellipse and joins the rest of the face tangentially.
function cornerWeight(dx, dy, radius, exponent) {
  const [rx, ry] = radius
  if (dx >= rx || dy >= ry) return 1
  const u = (1 - dx / rx) ** exponent, v = (1 - dy / ry) ** exponent
  return Math.max(0, 1 - u - v) / Math.max(1e-12, (1 - u) * (1 - v))
}

function boxFace(box, x, y, exponent, symmetric) {
  const hx = box.w / 2, hy = box.h / 2
  if (Math.abs(x) >= hx || Math.abs(y) >= hy) return 0
  let dome = (1 - (x / hx) ** 2) * (1 - (y / hy) ** 2)
  if (symmetric) return dome * cornerWeight(hx - Math.abs(x), hy - Math.abs(y), box.radii[0], exponent)
  for (let i = 0; i < 4; i++) {
    const dx = i === 0 || i === 3 ? hx + x : hx - x
    const dy = i < 2 ? hy + y : hy - y
    dome *= cornerWeight(dx, dy, box.radii[i], exponent)
  }
  return dome
}

function stamp(field, actor, material, id) {
  const { x, y, w, h, e, glyph, rim, widths } = actor
  const exponent = cornerExponent(actor)
  const thickness = widths.reduce((a, b) => a + b, 0) / 4
  if (!e || w <= 0 || h <= 0 || (rim && thickness <= 0.0001)) return
  const { bevel, span } = dimensions(actor, material)
  const outer = roundedBox(w, h, actor.radii),
    inner = rim && roundedBox(w, h, actor.radii, widths)
  const filledBox = !rim && !glyph
  const faceBox = actor.curve && filledBox && (bevel ? roundedBox(w, h, actor.radii, Array(4).fill(bevel)) : outer)
  const symmetricFace = faceBox && faceBox.radii.every(([rx, ry]) => rx === faceBox.radii[0][0] && ry === faceBox.radii[0][1])
  const scale = Math.min(w, h) / 2
  const openingRadius = glyph || !inner ? scale : Math.min(inner.w, inner.h) / 2
  const drapeGlyph = glyph && { n: glyph.n, grid: glyph.drapeGrid }
  const spanGlyph = glyph?.spanGrid && { n: glyph.n, grid: glyph.spanGrid }
  const bridged = !actor.backed && (glyph || (rim && widths.every((n) => n > 0.0001)))
  const cross = rim ? Math.min(scale, thickness / 2) : scale * (glyph ? 0.17 : 1)
  const { width, height, sx, sy } = field
  const aa = Math.max(0.25, 0.5 / Math.min(sx, sy))
  const refine = field.edgeTiles && actor.backed && e < 0
  const band = 2 + 1 / Math.min(sx, sy)
  const pad = Math.max(span, aa, refine ? band : 0) + 1
  const left = Math.max(0, Math.floor((x - w / 2 - pad) * sx))
  const top = Math.max(0, Math.floor((y - h / 2 - pad) * sy))
  const right = Math.min(width, Math.ceil((x + w / 2 + pad) * sx))
  const bottom = Math.min(height, Math.ceil((y + h / 2 + pad) * sy))
  const layer = e > 0 ? field.up : field.down,
    owner = e > 0 ? field.upOwner : field.downOwner
  const casterLayer = actor.castShadow === false ? null : e > 0 ? field.casterUp : field.casterDown
  for (let j = top; j < bottom; j++) {
    const py = (j + 0.5) / sy - y
    for (let i = left; i < right; i++) {
      const px = (i + 0.5) / sx - x
      let edge, outline, exteriorGlyph = false
      if (glyph) {
        const u = px / scale,
          v = py / scale
        const beyond = Math.hypot(u - clamp(u, -1, 1), v - clamp(v, -1, 1))
        const d = (glyphDistance(glyph, u, v) + beyond) * scale
        exteriorGlyph = d > 0
        outline = bridged && spanGlyph ? (glyphDistance(spanGlyph, u, v) + beyond) * scale : d
        edge = rim ? Math.max(d, -d - thickness) : d
        if (outline > 0 && span > 0) {
          const ax = clamp(u, -4, 4), ay = clamp(v, -4, 4)
          const drape = glyphDistance(drapeGlyph, ax / (1 + 0.75 * Math.abs(ax)), ay / (1 + 0.75 * Math.abs(ay)))
            + Math.hypot(u - ax, v - ay)
          outline += (Math.max(0, drape) * scale - outline) * smoothStep(0, 0.09, outline / scale)
        }
      } else {
        outline = distanceToBox(outer, px, py, exponent)
        edge = inner ? Math.max(outline, -distanceToBox(inner, px, py, exponent)) : outline
      }
      if (refine && Math.abs(edge) < band) field.edgeTiles[(j >> 3) * field.cols + (i >> 3)] = 1
      const free = bridged || exteriorGlyph ? outline : edge
      if (free > Math.max(span, aa)) continue
      const contact = Math.abs(e) - bevel + clamp(-edge, 0, bevel)
      let cloth
      if (bridged && rim && e > 0 && outline <= 0 && edge > 0 && span > 0) {
        const inset = Math.min(edge, openingRadius)
        const run = inset * (1 - 0.5 * inset / openingRadius)
        cloth = span / (span + run)
      } else {
        cloth = span > 0 ? (1 - clamp(free / span, 0, 1)) ** 2 : 1 - smoothStep(-aa, aa, edge)
      }
      let lift = contact * cloth
      if (actor.curve) {
        let face = 0
        if (faceBox) face = boxFace(faceBox, px, py, exponent, symmetricFace)
        else if (!filledBox) {
          const t = clamp((-edge - bevel) / Math.max(0.5, cross - bevel), 0, 1)
          face = t * (2 - t)
        }
        lift += e * actor.curve * material.maxFaceCurvature * face
      }
      const index = j * width + i
      if (casterLayer && lift > casterLayer[index]) casterLayer[index] = lift
      if (lift > layer[index]) {
        layer[index] = lift
        owner[index] = id
      }
    }
  }
}

export function sample(field, values, x, y) {
  const px = clamp(x * field.sx - 0.5, 0, field.width - 1)
  const py = clamp(y * field.sy - 0.5, 0, field.height - 1)
  const ix = Math.floor(px),
    iy = Math.floor(py),
    tx = px - ix,
    ty = py - iy
  const a = iy * field.width + ix,
    b = ix + 1 < field.width ? a + 1 : a
  const row = iy + 1 < field.height ? field.width : 0
  return (
    (values[a] + tx * (values[b] - values[a])) * (1 - ty) +
    (values[a + row] + tx * (values[b + row] - values[a + row])) * ty
  )
}

const tile = 8
export function makeTerrain(actors, material, width, height, cssWidth, cssHeight, markEdges = false) {
  const size = width * height,
    values = () => new Float32Array(size)
  const OwnerIds = actors.length > 255 ? Uint32Array : Uint8Array
  const field = {
    width,
    height,
    sx: width / cssWidth,
    sy: height / cssHeight,
    up: values(),
    down: values(),
    z: values(),
    nx: values(),
    ny: values(),
    nz: values(),
    upOwner: new OwnerIds(size),
    downOwner: new OwnerIds(size),
    cols: Math.ceil(width / tile),
    rows: Math.ceil(height / tile),
    highest: 0,
  }
  if (actors.some(actor => actor.e && actor.castShadow === false)) {
    field.casterUp = values()
    field.casterDown = values()
  }
  if (actors.some(actor => actor.e && actor.receiveLight === false)) field.noReceive = new Uint8Array(size)
  if (markEdges) field.edgeTiles = new Uint8Array(field.cols * field.rows)
  actors.forEach((a, i) => stamp(field, a, material, i + 1))
  const { z, nx, ny, nz, cols, rows } = field
  const peaks = new Float32Array(cols * rows).fill(-Infinity)
  const floor = field.casterUp ? -actors.reduce((max, actor) => actor.e < 0
    ? Math.max(max, -actor.e * (1 + Math.abs(actor.curve) * material.maxFaceCurvature)) : max, 1) : 0
  field.shadowZ = field.casterUp ?? z
  for (let i = 0; i < size; i++) {
    z[i] = field.up[i] - field.down[i]
    if (field.casterUp) {
      const caster = field.casterUp[i] - field.casterDown[i]
      field.shadowZ[i] = caster > z[i] + .015 ? floor : caster
    }
    if (field.noReceive) {
      const owner = field.downOwner[i] || field.upOwner[i]
      field.noReceive[i] = owner && actors[owner - 1].receiveLight === false ? 1 : 0
    }
  }
  delete field.casterUp
  delete field.casterDown
  // Keep the normal stencil about one CSS pixel wide at each sampling rate.
  const strideX = Math.max(1, Math.round(field.sx)),
    strideY = Math.max(1, Math.round(field.sy))
  for (let y = 0; y < height; y++) {
    const top = -Math.min(strideY, y) * width,
      bottom = Math.min(height - 1 - y, strideY) * width
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const l = i - Math.min(x, strideX),
        r = i + Math.min(width - 1 - x, strideX)
      const dx =
        ((3 * (z[l + top] + z[l + bottom] - z[r + top] - z[r + bottom]) + 10 * (z[l] - z[r])) * field.sx) /
        (32 * strideX)
      const dy =
        ((3 * (z[l + top] + z[r + top] - z[l + bottom] - z[r + bottom]) + 10 * (z[i + top] - z[i + bottom])) *
          field.sy) /
        (32 * strideY)
      const norm = 1 / Math.sqrt(1 + dx * dx + dy * dy)
      nx[i] = dx * norm
      ny[i] = dy * norm
      nz[i] = norm
      const k = (y >> 3) * cols + (x >> 3)
      peaks[k] = Math.max(peaks[k], field.shadowZ[i])
      field.highest = Math.max(field.highest, field.shadowZ[i])
    }
  }
  // An interpolation footprint can cross a tile boundary. A conservative
  // maximum lets shadow rays skip flat ground without skipping a narrow ridge.
  field.peaks = peaks.map((value, i) => {
    const x = i % cols,
      y = Math.floor(i / cols)
    for (let j = Math.max(0, y - 1); j <= Math.min(rows - 1, y + 1); j++)
      for (let k = Math.max(0, x - 1); k <= Math.min(cols - 1, x + 1); k++) value = Math.max(value, peaks[j * cols + k])
    return value
  })
  return field
}

export function horizon(f, x, y, z, dx, dy, reach, low, high, start = 0.65) {
  if (reach <= start || (low >= 0 && z >= f.highest - 0.015)) return low
  const vx = dx * f.sx,
    vy = dy * f.sy,
    px = x * f.sx,
    py = y * f.sy
  const incX = Math.sign(vx),
    incY = Math.sign(vy)
  let cx = Math.floor(px / tile),
    cy = Math.floor(py / tile)
  const strideX = vx ? tile / Math.abs(vx) : Infinity,
    strideY = vy ? tile / Math.abs(vy) : Infinity
  let nextX = vx ? ((cx + (vx > 0)) * tile - px) / vx : Infinity
  let nextY = vy ? ((cy + (vy > 0)) * tile - py) / vy : Infinity
  const density = Math.max(Math.abs(vx), Math.abs(vy)) / 0.9
  let slope = low,
    begin = Math.max(0.65, start)
  while (begin < reach && cx >= 0 && cy >= 0 && cx < f.cols && cy < f.rows) {
    const end = Math.min(nextX, nextY, reach)
    if (end > begin && f.peaks[cy * f.cols + cx] > z + 0.32 + Math.min(slope * begin, slope * end)) {
      const steps = Math.max(1, Math.ceil((end - begin) * density))
      const step = (end - begin) / steps
      for (let j = 0; j < steps; j++) {
        const t = begin + (j + 0.5) * step
        slope = Math.max(slope, (sample(f, f.shadowZ, x + dx * t, y + dy * t) - z - 0.32) / t)
        if (slope >= high) return high
      }
    }
    if (end >= reach) break
    if (nextX < nextY) {
      begin = Math.max(begin, nextX)
      nextX += strideX
      cx += incX
    } else {
      begin = Math.max(begin, nextY)
      nextY += strideY
      cy += incY
    }
  }
  return slope
}

// Group backed-recess edges into strips with a guard for surface normals
// and nearby shadow casters. The resolved footprints never overlap.
export function detailStrips(f, actors, material) {
  const ranges = []
  const gx = Math.ceil(3 * f.sx),
    gy = Math.ceil(3 * f.sy)
  let pixels = 0
  for (let ty = 0; ty < f.rows; ty++) {
    for (let tx = 0; tx < f.cols;) {
      if (!f.edgeTiles[ty * f.cols + tx]) {
        tx++
        continue
      }
      const left = tx * tile,
        top = ty * tile
      do {
        tx++
      } while (tx < f.cols && f.edgeTiles[ty * f.cols + tx])
      const right = Math.min(f.width, tx * tile),
        bottom = Math.min(f.height, top + tile)
      const x = Math.max(0, left - gx),
        y = Math.max(0, top - gy)
      const w = Math.min(f.width, right + gx) - x,
        h = Math.min(f.height, bottom + gy) - y
      pixels += w * h
      ranges.push({ left, top, right, bottom, x, y, w, h })
    }
  }
  const scale = Math.min(4, Math.floor(Math.sqrt(1000000 / Math.max(1, pixels))))
  if (scale < 2) return []
  return ranges.map(({ left, top, right, bottom, x, y, w, h }) => {
    const ox = x / f.sx,
      oy = y / f.sy
    const shifted = actors.map((a) => ({ ...a, x: a.x - ox, y: a.y - oy }))
    const terrain = makeTerrain(shifted, material, w * scale, h * scale, w / f.sx, h / f.sy)
    return { terrain, left, top, right, bottom, x, y, ox, oy, scale }
  })
}
