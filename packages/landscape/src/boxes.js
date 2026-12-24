/**
 * Return a uniform recessed box and the screen-space endpoints of its top cut.
 * A seam is not a gap. Keep curved cuts, multiple runs and tapers on the sampled path.
 */
export function grooveBox(g) {
  if (g.slice) return g.slice
  if (g.z >= 0 || g.end) return null
  if (g.box && g.closed) return [...g.box, 0, 0]
  const box = g.source?.box
  if (!box || !g.source.closed || g.paths.length !== 2) return null
  const [first, last] = g.paths
  const [cx, , hx, , r] = box
  if (first.start !== 0 || last.end !== g.L || last.start > 2 * (hx - r)) return null
  const start = cx - hx + r
  return [...box, start + first.end, start + last.start]
}
