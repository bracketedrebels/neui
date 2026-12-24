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
  return transition(u, g.shape)
}

// The original perimeter remains the coordinate system even after cuts.
export function widthAt(g, s) {
  if (!g.turns) return g.width
  for (const [start, end, from, to] of g.turns) {
    if (s < start) return from
    if (s < end) return from + (to - from) * transition((s - start) / (end - start), g.shape)
  }
  return g.turns[0][2]
}

// At a sharp join the nearest centreline is ambiguous. Split the two
// walls along the diagonal through their outer and inner intersections.
// Keep the original arc coordinate for cuts and tapering.
export function borderSample(g, data, i, out) {
  const d = out.d = data[i]
  out.x = data[i + 2]
  out.y = data[i + 3]
  if (!g.turns) return g.width
  const packed = data[i + 1]
  const index = strokeIndex(g.paths, packed, true)
  const s = packed - index
  const run = g.paths[index]
  for (let j = 0; j < 4; j++) {
    const [start, end, from, to] = g.turns[j]
    if (start !== end) continue
    const seam = j === 3 && s < g.L / 2
    const at = seam ? 0 : start
    const delta = s - at
    if (Math.abs(delta) > Math.max(from, to) / 2 + 2) continue
    if (at < run.start || at > run.end || (at === run.start && run.left) || (at === run.end && run.right)) continue
    const [x, y] = inward[j]
    const before = (out.x * x + out.y * y) * d + Math.max(0, delta)
    const after = (out.y * x - out.x * y) * d + Math.max(0, -delta)
    const first = before * to < after * from
    out.d = first ? before : after
    out.x = first ? x : -y
    out.y = first ? y : x
    return first ? from : to
  }
  return widthAt(g, s)
}

const inward = [[0, 1], [-1, 0], [0, -1], [1, 0]]

function transition(u, shape) {
  if (!shape || u === 0 || u === 1) return u
  const n = 2 ** Math.abs(shape)
  return shape > 0 ? (1 - (1 - u) ** n) ** (1 / n) : 1 - (1 - u ** n) ** (1 / n)
}
