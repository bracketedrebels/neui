/** Resolve all enabled exclusions against the same source arc, before solving. */
export function modify(g, read, modifiers) {
  return exclude(g, exclusions(g, read, modifiers))
}

/** Read CSS cuts before any asynchronous operator. */
export function exclusions(g, read, modifiers) {
  const ranges = []
  for (const { marker, at, len } of modifiers) {
    if (!g.el.classList.contains(marker)) continue
    const length = percentage(read(len))
    if (!length) continue
    const start = percentage(read(at))
    ranges.push([start, Math.min(1, start + length)])
    if (g.closed && start + length > 1) ranges.push([0, start + length - 1])
  }
  return ranges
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
  const source = g.localSegments ?? g.segments
  const cached = cuts.get(source)
  if (cached?.key === key) return place(g, cached)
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
      const from = locate(source, p, start)
      let i = from
      for (; i <= p.last; i++) {
        const seg = source[i]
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
  const cut = { key, segments, paths }
  cuts.set(source, cut)
  return place(g, cut)
}

function place(g, cut) {
  // Whole segments reference the current placement. Only cut endpoints need translation.
  if (cut.placement !== g.segments) {
    cut.placement = g.segments
    if (!g.localSegments || g.segments === g.localSegments) cut.positioned = cut.segments
    else {
      const positioned = []
      for (const p of cut.paths) {
        for (let i = p.first; i <= p.last; i++) {
          const s = cut.segments[i], j = p.from + i - p.first
          positioned.push(s === g.localSegments[j] ? g.segments[j] :
            [s[0] + g.tx, s[1] + g.ty, s[2], s[3], s[4], s[5], s[6]])
        }
      }
      cut.positioned = positioned
    }
  }
  return { ...g, source: g, segments: cut.positioned, paths: cut.paths, box: null, closed: false,
    geomKey: g.geomKey + cut.key, shapeKey: (g.shapeKey ?? g.geomKey) + cut.key }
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
