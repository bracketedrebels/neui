/**
 * Top cuts use screen-space x endpoints. A cut across a square start corner
 * uses distances along the top and left edges, followed by a corner flag
 * and the radius of the opposite corner.
 * Keep curved cuts, multiple gaps and tapers on the sampled path.
 */
export function grooveBox(g) {
  if (g.slice) return g.slice
  if (g.z >= 0 || g.end) return null
  if (g.box && g.closed) return g.box[5] ? null : [...g.box, 0, 0]
  const box = g.source?.box
  if (!box || !g.source.closed) return null
  const [first, last] = g.paths
  const [cx, cy, hx, hy, r, squareStart, endRadius] = box
  if (squareStart) {
    if (g.paths.length !== 1) return null
    const top = first.start, left = g.L - first.end
    // Both strip painters divide the corners at the box centre lines.
    if (endRadius > r || r > Math.min(hx, hy)) return null
    if (top <= 0 || left <= 0 || top > 2 * hx - r || left > 2 * hy - r) return null
    return [cx, cy, hx, hy, r, top, left, true, endRadius]
  }
  if (g.paths.length !== 2) return null
  if (first.start !== 0 || last.end !== g.L || last.start > 2 * (hx - r)) return null
  const start = cx - hx + r
  return [...box, start + first.end, start + last.start]
}

/** Split the sampled arc length between the two matching corners and the opposite radius. */
export function cornerLength(L, hx, hy, r, endRadius) {
  const radii = 2 * r + endRadius
  return (L - 4 * (hx + hy) + 2 * radii) * r / radii
}

/**
 * Clip the combined glow to the outer lip if all active lamps belong to
 * one box and point strictly inside. Its curved emitters have different
 * normals, so masking individual samples alone can still light the outside.
 */
export function glowClip(items) {
  let frame
  for (const g of items) {
    for (const lamp of g.lamps) {
      if (!lamp.power) continue
      if (lamp.soft !== 0 || lamp.in !== 0 || (frame && frame !== g)) return null
      frame = g
    }
  }
  const box = frame && grooveBox(frame)
  if (!box) return null
  const [cx, cy, hx, hy, r, , , corner, endRadius = r] = box
  const pad = frame.width / 2
  return { rect: [cx, cy, hx + pad, hy + pad], radii: [corner ? pad : r + pad, r + pad, endRadius + pad, r + pad] }
}
