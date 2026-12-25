import { strokes } from './rays.js'

/** Materialize solver chords only on demand. A translation shares local topology. */
export function discretize(item) {
  const { contour, tx, ty } = item
  let mesh = meshes.get(contour)
  if (!mesh) {
    mesh = flatten(contour)
    if (!mesh) return
    meshes.set(contour, mesh)
  }
  const { segments: localSegments, paths, L, turns } = mesh
  const prior = placements.get(item.el)
  let segments = prior?.mesh === mesh && prior.tx === tx && prior.ty === ty ? prior.segments : undefined
  if (!segments) {
    segments =
      !tx && !ty ? localSegments : localSegments.map(([x, y, u, v, d, k, dot]) => [x + tx, y + ty, u, v, d, k, dot])
    placements.set(item.el, { mesh, tx, ty, segments })
  }
  return { ...item, localSegments, segments, paths, L, turns: item.turns ? turns : undefined }
}

const meshes = new WeakMap()
const placements = new WeakMap()
const samples = new WeakMap()

function flatten(contour) {
  const segments = [],
    turns = []
  let L = 0
  for (const span of contour.spans) {
    const start = L
    const { curve, x, y, dot } = span
    if (curve.length > 0) {
      let parts = samples.get(curve)
      if (!parts) {
        parts = chords(curve)
        samples.set(curve, parts)
      }
      for (const [a, b, u, v, d] of parts) {
        segments.push([a + x, b + y, u, v, d, L, dot])
        L += d
      }
    }
    if (span.widths) turns.push([start, L, ...span.widths])
  }
  if (!segments.length) return
  const paths = contour.border
    ? [{ first: 0, last: segments.length - 1, start: 0, end: L, loop: true, left: false, right: false }]
    : strokes(segments)
  return { segments, paths, L, turns }
}

// Projected CSS pixels. Test interior points against the finite chord, including
// the two halves of an inflection and collinear reversals.
function chords(curve) {
  const parts = []
  function visit(a, b, p, q, depth) {
    const dx = q[0] - p[0],
      dy = q[1] - p[1],
      d2 = dx * dx + dy * dy
    if (curve.point && depth < 16) {
      const m = (a + b) / 2,
        middle = curve.point(m)
      const error = ([x, y]) => {
        x -= p[0]
        y -= p[1]
        const t = d2 ? Math.max(0, Math.min(1, (x * dx + y * dy) / d2)) : 0
        return (x - t * dx) ** 2 + (y - t * dy) ** 2
      }
      if (Math.max(error(middle), error(curve.point((a + m) / 2)), error(curve.point((m + b) / 2))) > 0.01 ** 2) {
        visit(a, m, p, middle, depth + 1)
        visit(m, b, middle, q, depth + 1)
        return
      }
    }
    if (d2 > 1e-10) parts.push([p[0], p[1], dx, dy, Math.sqrt(d2)])
  }
  let start = 0,
    from = curve.from
  if (curve.breaks)
    for (const end of curve.breaks) {
      const to = curve.point(end)
      visit(start, end, from, to, 0)
      start = end
      from = to
    }
  visit(start, 1, from, curve.to, 0)
  return parts
}
