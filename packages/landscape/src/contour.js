import svgpath from 'svgpath'
import { arc, bezier, line } from './curves.js'

/** Compile SVG or shaped glyphs, retaining provenance through shorthand expansion. */
export function pathContour(groups, previous) {
  const spans = [],
    runs = new Map()
  let length = 0,
    closed = true
  for (const { path, glyph, dots } of groups) {
    const parsed = svgpath(path)
    if (parsed.err) continue
    const commands = parsed.segments.map((s) => s[0])
    const parts = parsed.abs().unshort().segments
    let x = 0,
      y = 0,
      mx = 0,
      my = 0,
      subpath = -1,
      first = spans.length,
      dot = false
    const finish = () => {
      if (spans.length === first) return
      if (length - spans[first].start > 18000) {
        length = spans[first].start
        spans.length = first
        return
      }
      const start = spans[first].curve.from,
        end = spans.at(-1).curve.to
      if (Math.hypot(start[0] - end[0], start[1] - end[1]) > 0.001) closed = false
    }
    for (const [command, segment] of parts.entries()) {
      const [op, ...values] = segment
      if (op === 'M') {
        finish()
        first = spans.length
        subpath++
        x = mx = values[0]
        y = my = values[1]
        dot = dots?.has(subpath) ?? false
        continue
      }
      const u = op === 'Z' ? mx : op === 'V' ? x : values.at(op === 'H' ? -1 : -2)
      const v = op === 'Z' ? my : op === 'H' ? y : values.at(-1)
      const key = [x, y, ...segment, ...(op === 'Z' ? [mx, my] : [])].join(',')
      let curve = previous?.get(key)
      if (!curve) {
        if (op === 'A') curve = arc([x, y], values, identity)
        else if (op === 'Q' || op === 'C') {
          const points = [[x, y]]
          for (let i = 0; i < values.length; i += 2) points.push([values[i], values[i + 1]])
          curve = bezier(points)
        } else curve = line(x, y, u, v)
      }
      runs.set(key, curve)
      x = u
      y = v
      if (!Number.isFinite(curve.length)) return
      const source = { kind: glyph === undefined ? 'path' : 'text', glyph, subpath, command, op: commands[command] }
      spans.push({ curve, source, start: length, end: length + curve.length, x: 0, y: 0, dot })
      length += curve.length
    }
    finish()
  }
  return { spans, runs, length, closed }
}

/** Transform analytic axes before measuring arc length. Offset belongs to placement. */
export function projectContour(local, { a, b, c, d }) {
  if (a === 1 && b === 0 && c === 0 && d === 1) return local
  const key = [a, b, c, d].join(',')
  const transform = (x, y) => [a * x + c * y, b * x + d * y]
  let length = 0
  const spans = local.spans.map((span) => {
    const base = span.curve
    const cached = projections.get(base)
    let curve = cached?.key === key ? cached.curve : undefined
    if (!curve) {
      if (base.kind === 'line') curve = line(...transform(...base.from), ...transform(...base.to))
      else if (base.points) curve = bezier(base.points.map((p) => transform(...p)))
      else curve = arc(base.from, base.args, transform)
      projections.set(base, { key, curve })
    }
    const start = length
    length += curve.length
    return { ...span, curve, start, end: length }
  })
  return { spans, length, closed: local.closed }
}

// A single projected variant per primitive bounds retention during animated zoom.
const projections = new WeakMap()

function identity(x, y) {
  return [x, y]
}
