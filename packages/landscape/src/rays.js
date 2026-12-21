// Arc length stays continuous across moves. Split only where the centreline actually breaks.
const cache = new WeakMap()
const EPS = 0.18 // CSS px, below the resolution of the sampled outline
export function strokes(segments) {
  if (cache.has(segments)) return cache.get(segments)
  const paths = []
  for (let i = 0; i < segments.length; i++) {
    const [x, y, u, v, d, k] = segments[i],
      prev = paths.at(-1)
    if (!prev || Math.hypot(x - prev.b[0], y - prev.b[1]) > 0.001) paths.push({ first: i, start: k, a: [x, y] })
    Object.assign(paths.at(-1), { last: i, end: k + d, b: [x + u, y + v] })
  }
  // A tip can meet a segment interior (T junction), even on a different stroke.
  function free([x, y], s) {
    for (const [a, b, u, v, d, k] of segments) {
      const f = Math.max(0, Math.min(1, ((x - a) * u + (y - b) * v) / (d * d)))
      if (Math.abs(s - k - d * f) <= EPS * 2) continue
      if ((a + u * f - x) ** 2 + (b + v * f - y) ** 2 <= EPS * EPS) return false
    }
    return true
  }
  for (const p of paths) {
    p.loop = Math.hypot(p.a[0] - p.b[0], p.a[1] - p.b[1]) < 0.001
    const isolated = segments[p.first][6] === true
    p.left = !isolated && !p.loop && free(p.a, p.start)
    p.right = !isolated && !p.loop && free(p.b, p.end)
    // Direction from a short secant is less sensitive to skeleton pixel noise.
    for (const side of ['left', 'right']) {
      if (!p[side]) continue
      const left = side === 'left',
        tip = left ? p.a : p.b
      const s = left ? Math.min(p.start + 4, p.end) : Math.max(p.end - 4, p.start)
      let i = left ? p.first : p.last
      while (i < p.last && segments[i + 1][5] <= s) i++
      while (i > p.first && segments[i][5] > s) i--
      const [x, y, u, v, d, k] = segments[i],
        dx = tip[0] - x - (u * (s - k)) / d,
        dy = tip[1] - y - (v * (s - k)) / d,
        l = Math.hypot(dx, dy)
      if (l > 0.001) p[side + 'Dir'] = [dx / l, dy / l]
    }
  }
  cache.set(segments, paths)
  return paths
}
export function breaks(segments) {
  return strokes(segments)
    .slice(1)
    .map((p) => p.start)
}
