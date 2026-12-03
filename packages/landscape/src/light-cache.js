import { irradianceSegments, sourceArc } from './scene.js'

// Anchor the optical intervals to geometry. A cell ends at a sharp corner or a
// disconnected SVG contour so interpolating a moving endpoint never crosses either.
export function contourCells(path) {
  const cells = []
  if (!path.length) return cells
  const maxSpan = Math.min(24, path.length / 14)
  let start = 0
  function divide(stop) {
    const count = Math.ceil((stop - start) / maxSpan)
    for (let j = 0; j < count; j++) {
      const span = (stop - start) / count
      cells.push({ index: cells.length, at: (start + j * span) / path.length, length: span / path.length, span })
    }
    start = stop
  }
  for (let i = 1; i < path.edges.length; i++) {
    const before = path.edges[i - 1],
      after = path.edges[i]
    if (
      Math.hypot(before.b[0] - after.a[0], before.b[1] - after.a[1]) > 1e-5 ||
      before.normal[0] * after.normal[0] + before.normal[1] * after.normal[1] < 0.8
    )
      divide(path.lengths[i])
  }
  divide(path.length)
  return cells
}

export function lightInterval(cells, at, length) {
  const pieces = []
  const start = length >= 1 ? 0 : ((at % 1) + 1) % 1
  function overlap(from, to) {
    for (const cell of cells) {
      if (cell.at >= to) break
      const begin = Math.max(0, (from - cell.at) / cell.length)
      const end = Math.min(1, (to - cell.at) / cell.length)
      if (end - begin < 1e-8) continue
      const leftEnd = Math.min(0.5, end),
        rightStart = Math.max(0.5, begin)
      const left = 2 * Math.max(0, leftEnd - begin),
        right = 2 * Math.max(0, end - rightStart)
      // Integrate a bounded linear approximation to the response within each
      // half. At the ends of each half the cumulative energy is exact.
      const moment = left * (begin + leftEnd - 0.5) + right * (rightStart + end - 1.5)
      pieces.push({ cell, left, right, moment })
    }
  }
  overlap(start, Math.min(1, start + length))
  if (start + length > 1) overlap(0, start + length - 1)
  return pieces
}

export function basisSegments(actor, track, cell) {
  const data = []
  for (let half = 0; half < 2; half++) {
    const arc = sourceArc(track, { at: cell.at + (half * cell.length) / 2, length: cell.length / 2 })
    const values = irradianceSegments(actor, arc)
    for (let i = 0; i < values.length; i += 7) data.push(...values.subarray(i, i + 7), half + 1)
  }
  return new Float32Array(data)
}

// Pin the resident inputs before assigning missing tiles. The returned list is
// valid until the caller submits its gather draw, including when a wrapped arc
// uses the two ends of the same tile.
export function reserveSections(resident, capacity, keys) {
  for (const key of keys) {
    if (!resident.has(key)) continue
    const index = resident.get(key)
    resident.delete(key)
    resident.set(key, index)
  }
  return keys.map((key) => {
    if (resident.has(key)) return { index: resident.get(key), fresh: false }
    let index = resident.size
    if (index >= capacity) {
      const oldest = resident.keys().next().value
      index = resident.get(oldest)
      resident.delete(oldest)
    }
    resident.set(key, index)
    return { index, fresh: true }
  })
}
