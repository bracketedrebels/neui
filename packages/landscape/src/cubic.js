/** Sample one absolute cubic at equal arc intervals, retaining the native segment count. */
export function sampleCubic(path, count, parts) {
  const match = cubic.exec(path)
  if (!match) return false
  const [x0, y0, x1, y1, x2, y2, x3, y3] = match.slice(1).map(Number)
  const ax = x1 - x0,
    ay = y1 - y0
  const bx = x2 - x1 - ax,
    by = y2 - y1 - ay
  const cx = x3 - 2 * x2 + x1,
    cy = y3 - 2 * y2 + y1
  // Chord interpolation error <= max|B''| / (8 * steps²).
  const curvature = 6 * Math.max(Math.hypot(bx, by), Math.hypot(cx, cy))
  const steps = Math.max(1, Math.ceil(Math.sqrt(curvature / (8 * 0.003))))
  if (!Number.isFinite(steps) || steps > 4096) return false
  const table = new Float64Array((steps + 1) * 3)
  table[0] = x0
  table[1] = y0
  let total = 0
  for (let i = 1; i <= steps; i++) {
    const t = i / steps,
      k = 3 * i
    const x = x0 + t * (3 * ax + t * (3 * bx + t * (cx - bx)))
    const y = y0 + t * (3 * ay + t * (3 * by + t * (cy - by)))
    total += Math.hypot(x - table[k - 3], y - table[k - 2])
    table[k] = x
    table[k + 1] = y
    table[k + 2] = total
  }
  if (!(total > 0)) return false
  let x = x0,
    y = y0,
    k = 3
  for (let i = 1; i < count; i++) {
    const s = (total * i) / count
    while (table[k + 2] < s) k += 3
    const t = (s - table[k - 1]) / (table[k + 2] - table[k - 1])
    const u = table[k - 3] + t * (table[k] - table[k - 3])
    const v = table[k - 2] + t * (table[k + 1] - table[k - 2])
    parts.push([x, y, u, v, false])
    x = u
    y = v
  }
  parts.push([x, y, x3, y3, false])
  return true
}

// Only collapse a single straight run. Collinear controls can still reverse direction.
export function straightPath(path, parts) {
  const match = line.exec(path) || cubic.exec(path)
  if (!match) return false
  const coords = match.slice(1).map(Number)
  const [x, y] = coords
  const u = coords.at(-2), v = coords.at(-1)
  const dx = u - x, dy = v - y
  const length2 = dx * dx + dy * dy
  if (!length2 || !Number.isFinite(length2)) return false
  let prior = 0
  for (let i = 2; i < coords.length - 2; i += 2) {
    const a = coords[i] - x, b = coords[i + 1] - y
    const t = a * dx + b * dy
    if (a * dy !== b * dx || t < prior || t > length2) return false
    prior = t
  }
  parts.push([x, y, u, v, false])
  return true
}

// Canonical absolute M/C subpaths only. Native SVG handles all other syntax.
const number = '(-?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:e[+-]?[0-9]+)?)'
const cubic = new RegExp('^M\\s*' + number + '\\s+' + number + '\\s*C\\s*' + Array(6).fill(number).join('\\s+') + '$')
const line = new RegExp('^M\\s*' + number + '\\s+' + number + '\\s*L\\s*' + number + '\\s+' + number + '$')
