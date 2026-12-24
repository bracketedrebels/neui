/** Resolve the requested cap sizes and exclusions before lighting and solving the complete contour. */
export function modify(g, read, modifiers) {
  const ranges = []
  let frozen
  for (const { marker, at, len, kind } of modifiers) {
    if (!g.el.classList.contains(marker)) continue
    if (kind === 'freeze') {
      frozen = ['freeze-top', 'freeze-bottom', 'freeze-pad'].map(key => parseFloat(read(key)))
      continue
    }
    const length = percentage(read(len))
    if (!length) continue
    const start = percentage(read(at))
    ranges.push([start, Math.min(1, start + length)])
    if (g.closed && start + length > 1) ranges.push([0, start + length - 1])
  }
  const shape = exclude(g, ranges)
  return shape && frozen ? { ...shape, frozen } : shape
}

/** Build the visible runs. Uncut segments and their source distances stay shared. */
export function exclude(g, ranges) {
  if (!ranges.length) return g
  const visible = []
  let cursor = 0
  for (const [a, b] of ranges.sort((x, y) => x[0] - y[0])) {
    if (b <= a) continue
    if (a > cursor) visible.push([cursor * g.L, a * g.L])
    cursor = Math.max(cursor, b)
  }
  if (!cursor) return g
  if (cursor < 1) visible.push([cursor * g.L, g.L])
  if (!visible.length) return null

  const key = JSON.stringify(visible)
  const cached = cuts.get(g.segments)
  if (cached?.key === key) return { ...g, source: g, ...cached.data }
  const segments = [],
    paths = []
  let run = 0
  for (const p of g.paths) {
    const offset = paths.length
    while (run < visible.length && visible[run][1] <= p.start) run++
    for (let r = run; r < visible.length && visible[r][0] < p.end; r++) {
      const start = Math.max(p.start, visible[r][0])
      const end = Math.min(p.end, visible[r][1])
      if (end - start < 1e-5) continue
      const first = segments.length
      const from = locate(g.segments, p, start)
      let i = from
      for (; i <= p.last; i++) {
        const seg = g.segments[i]
        const [x, y, u, v, d, k, dot] = seg
        if (k >= end) break
        const a = Math.max(0, start - k),
          b = Math.min(d, end - k)
        if (b <= a) continue
        if (a === 0 && b === d) segments.push(seg)
        else segments.push([x + (u * a) / d, y + (v * a) / d, (u * (b - a)) / d, (v * (b - a)) / d, b - a, k + a, dot])
      }
      if (first === segments.length) continue
      paths.push({
        first,
        last: segments.length - 1,
        from,
        start,
        end,
        left: start > p.start || p.left,
        right: end < p.end || p.right,
      })
    }
    if (p.loop && paths.length > offset) {
      const a = paths[offset],
        b = paths.at(-1)
      if (a.start === p.start && b.end === p.end) {
        // The SVG seam is not a cap. Carry the taper distance across it.
        if (a !== b) {
          a.before = b.end - b.start
          b.after = a.end - a.start
        }
      } else {
        if (a.start === p.start) a.left = true
        if (b.end === p.end) b.right = true
      }
    }
  }
  if (!segments.length) return null
  const data = { segments, paths, box: null, closed: false, geomKey: g.geomKey + key }
  cuts.set(g.segments, { key, data })
  return { ...g, source: g, ...data }
}

// Only retain the last cut per source, even during long transitions.
const cuts = new WeakMap()

function percentage(value) {
  return Math.min(1, Math.max(0, parseFloat(value) / 100 || 0))
}

function locate(segments, p, s) {
  let lo = p.first,
    hi = p.last + 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (segments[mid][5] > s) hi = mid
    else lo = mid
  }
  return lo
}
