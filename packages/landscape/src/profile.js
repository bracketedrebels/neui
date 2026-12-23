// A raster sample at the last point of a stroke and the first point of the
// next stroke can have the same s. Reserve one unit per break in the atlas only.
export function strokeIndex(paths, s, packed = false) {
  let lo = 0,
    hi = paths.length
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1
    if (s < paths[m].start + (packed ? m : 0)) hi = m
    else lo = m
  }
  return lo
}
export function rasterTaper(g, q) {
  if (!g.end) return 1
  const i = g.paths ? strokeIndex(g.paths, q, true) : 0
  return taper(g, q - i, g.paths?.[i])
}
export function taper(g, s, path) {
  if (g.closed || !(g.end > 0)) return 1
  const p = g.whole ? null : (path ?? (g.paths && g.paths[strokeIndex(g.paths, s)]))
  const d = p
    ? Math.min(s - p.start + (p.left ? 0 : (p.before ?? Infinity)), p.end - s + (p.right ? 0 : (p.after ?? Infinity)))
    : Math.min(s, g.L - s)
  const u = Math.max(0, Math.min(1, d / g.end))
  if (!g.shape || u === 0 || u === 1) return u
  const n = 2 ** Math.abs(g.shape)
  return g.shape > 0 ? (1 - (1 - u) ** n) ** (1 / n) : 1 - (1 - u ** n) ** (1 / n)
}
