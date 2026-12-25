import { expect, it, vi } from 'vitest'
import { pathContour } from '../src/contour.js'
import { discretize } from '../src/discretize.js'
import { borderPath, geometry } from '../src/geometry.js'

it('measures a cubic before sampling, then shares local chords across frames and translations', () => {
  const read = pathReader()
  const d = 'M0 0 C0 100 100 100 100 0'
  const first = read(d)
  const curve = first.contour.spans[0].curve
  expect(first.L).toBeCloseTo(200, 7)
  expect(curve.point(0.5)).toEqual([50, 75])
  expect(first).not.toHaveProperty('segments')
  const point = vi.spyOn(curve, 'point')
  const moved = read(d, { e: 11 })
  expect(point).not.toHaveBeenCalled()
  const mesh = discretize(first)
  expect(point).toHaveBeenCalled()
  expect(mesh.L).toBeCloseTo(first.L, 1)
  point.mockClear()
  const other = discretize(moved)
  expect(other.localSegments).toBe(mesh.localSegments)
  expect(other.segments[0][0]).toBe(11)
  expect(discretize(moved).segments).toBe(other.segments)
  expect(point).not.toHaveBeenCalled()
  expect(mesh.segments[0][0]).toBe(0)
  expect(read(d, { a: 2, d: 2 }).L).toBeCloseTo(400, 6)
  expect(read(d).contour).toBe(first.contour)
})

it('preserves implicit, relative and smooth command semantics through edits', () => {
  const read = pathReader()
  const d = 'M1 2 h5 v8 c0 0 4 0 10 0 s8 5 10 2 q3 4 5 0 t5 0 z m100 0 l10 0'
  const g = read(d)
  const spans = g.contour.spans
  expect(spans.map((s) => s.source.op)).toEqual(['h', 'v', 'c', 's', 'q', 't', 'z', 'l'])
  expect(spans[2].curve.kind).toBe('line')
  expect(spans[3].curve.points[1]).toEqual([22, 10])
  expect(spans[5].curve.points[1]).toEqual([33, 8])
  expect(spans[7].curve.from).toEqual([101, 2])
  expect(spans[7].source.subpath).toBe(1)
  const next = read(d.replace('l10', 'l20'))
  expect(next.contour.spans[3].curve).toBe(spans[3].curve)
  expect(next.L - g.L).toBeCloseTo(10)
  expect(discretize(next).paths).toHaveLength(2)
  const scaled = read(d, { a: 2 })
  const edited = read(d.replace('l10', 'l20'), { a: 2 })
  expect(edited.contour.spans[3].curve).toBe(scaled.contour.spans[3].curve)
  expect(edited.L - scaled.L).toBeCloseTo(20)
})

it('retains a reversal inside the chord even when all control points lie on it', () => {
  const read = pathReader()
  const g = read('M0 0 C90 0 10 0 100 0 C170 0 70 0 150 0')
  expect(g.contour.spans[1].curve.kind).toBe('cubic')
  expect(g.L).toBeGreaterThan(150)
  expect(discretize(g).L).toBeCloseTo(g.L, 6)
  expect(discretize(read('M0 0 C0 0 0 0 100 0')).segments).toHaveLength(1)
  expect(discretize(read('M0 0 C100 0 -100 0 0 0')).segments).toHaveLength(3)
})

it('keeps endpoint arcs analytical under affine projection, including rotated relative arcs', () => {
  const read = pathReader()
  const d = 'M10 0 a10 10 0 0110 10'
  expect(read(d).L).toBeCloseTo(5 * Math.PI, 6)
  const g = read(d, { b: 0.4, c: 0.3, d: 2 })
  const arc = g.contour.spans[0].curve
  expect(arc.kind).toBe('ellipticalArc')
  expect(arc.point(0)[0]).toBeCloseTo(10)
  expect(arc.point(1)[1]).toBeCloseTo(28)
  expect(discretize(g).L).toBeCloseTo(g.L, 1)
  expect(read('M0 0 A1 1 45 1 0 20 0').L).toBeCloseTo(10 * Math.PI, 5)
  expect(read('M0 0 A0 10 0 0 1 20 0').L).toBe(20)
})

it('keeps the original glyph and contour on each text stroke and preserves isolated dots', () => {
  const c = pathContour([
    { glyph: 2, path: 'M1 0 L2 0 M4 0 L8 0', dots: new Set([1]) },
    { glyph: 5, path: 'M9 0 Q11 7 12 0' },
  ])
  expect(c.spans.map((s) => [s.source.glyph, s.source.subpath, s.dot])).toEqual([
    [2, 0, false],
    [2, 1, true],
    [5, 0, false],
  ])
})

it('retains four sides and corners at uniform width and reuses a squircle through a resize', () => {
  const build = (h) => borderPath(200, h, Array(4).fill('40px'), [0, 0, 0, 0], Array(4).fill('squircle'))
  const a = build(200),
    b = build(260)
  expect(a.spans.map((s) => s.source.side ?? s.source.corner)).toEqual([
    'top',
    'top-right',
    'right',
    'bottom-right',
    'bottom',
    'bottom-left',
    'left',
    'top-left',
  ])
  expect(a.spans[1].curve).toBe(b.spans[1].curve)
  expect(a.spans[1].curve.length).toBeCloseTo(70.17698, 3)
  expect(b.length - a.length).toBeCloseTo(120)
  const ring = borderPath(80, 80, Array(4).fill('50%'), [0, 0, 0, 0], Array(4).fill('round'), 'ellipse')
  expect(ring.length).toBeCloseTo(80 * Math.PI)
  expect(ring.spans.map((s) => s.source.quadrant)).toEqual([1, 2, 3, 0])
})

it('limits oversized subpaths independently before applying screen scale', () => {
  const read = pathReader()
  expect(read('M0 0 L20000 0 M0 3 L12 3', { a: 2 }).L).toBe(24)
  expect(read('M0 0 L20000 0', { a: 0.1 })).toBeUndefined()
})

function pathReader() {
  const el = document.createElement('div')
  return (path, matrix = {}) =>
    geometry(
      el,
      () => 'auto',
      { left: 0, top: 0 },
      {
        kind: 'path',
        bounds: {},
        commands: [{ command: 'M', args: path.slice(1) }],
        matrix: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, ...matrix },
      },
    )
}
