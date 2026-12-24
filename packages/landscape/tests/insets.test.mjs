import { afterEach, expect, test, vi } from 'vitest'
import { cornerLength, grooveBox } from '../src/boxes.js'
import { geometry, insetBox } from '../src/geometry.js'
import { exclude, modify } from '../src/intervals.js'
import { intervals } from '../src/material.js'
import { policy } from '../src/policy.mjs'

test('shape insets shorten the measured box without shifting its horizontal coordinates', () => {
  const box = { top: -50, left: 21, height: 200, width: 140 }
  const read = key => key === 'inset-top' ? '62.5px' : '20px'
  expect(insetBox(box, read)).toEqual({ top: 12.5, left: 21, height: 117.5, width: 140 })
  expect(insetBox(box, () => '-1px')).toBe(box)
  expect(insetBox(box, () => '100px')).toBeNull()
  expect(policy({ 'inset-top': '12px' }).fixed['inset-top']).toBe('12px')
  expect(() => policy({ 'inset-bottom': '12' })).toThrow()
})

afterEach(() => vi.unstubAllGlobals())

test('round corners retain arc length while the straight sides cost one segment each during scroll', () => {
  const shape = measureBox({ width: 358, height: 10000, radius: 26 })
  const a = shape(500, 8700)
  const b = shape(600, 8830)
  expect(a.box).toEqual([190, 900, 179, 400, 26])
  expect(a.segments[0]).toEqual([37, 500, 306, 0, 306, 0, false])
  expect(a.segments.filter(segment => segment[4] > 1.35).map(segment => segment.slice(2, 4)))
    .toEqual([[306, 0], [0, 748], [-306, 0], [0, -748]])
  expect(a.paths).toHaveLength(1)
  expect(a.closed).toBe(true)
  expect(a.paths[0].end).toBe(a.L)
  expect(Math.abs(a.L - (2 * (306 + 748) + 52 * Math.PI))).toBeLessThan(0.01)
  expect(a.segments.length).toBeLessThan(180)
  expect(b.segments).toHaveLength(a.segments.length)
  expect(a.L - b.L).toBeCloseTo(460)
  expect(b.segments[0][1]).toBe(600)
})

test('a caption can split a single straight side without moving lights on the remaining stroke', () => {
  const shape = measureBox({ width: 358, height: 800, radius: 26 })(12, 0)
  const cut = exclude(shape, [[5 / shape.L, 205 / shape.L]])
  expect(cut.L).toBe(shape.L)
  expect(cut.paths.map(p => p.from)).toEqual([0, 0])
  expect(cut.segments[0][4]).toBeCloseTo(5)
  expect(cut.segments[1][0]).toBeCloseTo(242)
  expect(cut.segments[1][5]).toBeCloseTo(205)
  const samples = []
  for (const distance of [120, 230]) {
    intervals(cut, { at: distance / shape.L, len: 0, r: 24 }, (i, s) => samples.push([i, s]))
  }
  expect(samples).toHaveLength(1)
  expect(samples[0][0]).toBe(1)
  expect(samples[0][1]).toBeCloseTo(230)
})

test('inset border centre lines preserve square corners and normalized capsules', () => {
  const square = measureBox({ width: 120, height: 80, radius: 0, border: 4 })(10, 0)
  expect(square.segments).toHaveLength(4)
  expect(square.box).toEqual([71, 45, 58, 33, 0])
  expect(square.L).toBe(364)
  expect(square.closed).toBe(true)

  const pill = measureBox({ width: 120, height: 80, radius: 100, border: 4 })(10, 10)
  expect(pill.box).toEqual([71, 40, 58, 28, 28])
  expect(pill.closed).toBe(true)
  expect(pill.segments.filter(segment => segment[4] > 1.35)).toHaveLength(2)
  expect(Math.abs(pill.L - (120 + 56 * Math.PI))).toBeLessThan(0.01)
})

test('a seam gap cuts the two straight edges even for a label shorter than the other radii', () => {
  const shape = measureBox({ width: 358, height: 10000, radius: 43, start: 0, end: 23 })(500, 8700)
  const length = 2 * (358 + 800) - (2 - Math.PI / 2) * (43 + 43 + 23)
  expect(shape.L).toBeCloseTo(length, 1)
  expect(shape.segments.filter(segment => segment[4] > 1.35).map(segment => segment.slice(2, 4)))
    .toEqual([[315, 0], [0, 734], [-292, 0], [0, -757]])
  expect(shape.closed).toBe(true)
  expect(grooveBox({ ...shape, z: -1 })).toBeNull()
  shape.el.classList.add('gap')
  const settings = { at: 100 * (length - 9) / length + '%', len: 100 * (9 + 18) / length + '%' }
  const g = modify({ ...shape, z: -1 }, key => settings[key], [{ marker: 'gap', at: 'at', len: 'len' }])
  expect(g.paths).toHaveLength(1)
  expect(g.paths[0].start).toBeCloseTo(18)
  expect(g.paths[0].end).toBeCloseTo(shape.L - 9)
  expect(g.L).toBe(shape.L)
  const [x, y, hx, hy, r, top, left, corner, br] = grooveBox(g)
  expect([x, y, hx, hy, r, corner, br]).toEqual([190, 900, 179, 400, 43, true, 23])
  expect(top).toBeCloseTo(18)
  expect(left).toBeCloseTo(9)
  expect(g.segments[0][0]).toBeCloseTo(11 + top)
  const last = g.segments.at(-1)
  expect(last[1] + last[3]).toBeCloseTo(500 + left)
  const right = g.segments.find(segment => segment[3] === 734)
  expect(right[5]).toBeCloseTo(315 + cornerLength(g.L, hx, hy, r, br))
  const samples = []
  for (const distance of [11, right[5] + 20, shape.L - 20, shape.L - 1]) {
    intervals(g, { at: distance / g.L, len: 0, r: 44 }, (i, s) => samples.push(s))
  }
  expect(samples).toHaveLength(2)
  expect(samples[0]).toBeCloseTo(right[5] + 20)
  expect(samples[1]).toBeCloseTo(shape.L - 20)
  expect(grooveBox({ ...g, paths: [{ ...g.paths[0], start: 316 }] })).toBeNull()
  expect(grooveBox({ ...g, paths: [{ ...g.paths[0], end: g.L - 758 }] })).toBeNull()
})

function measureBox({ width, height, radius, border = 0, start = radius, end = radius }) {
  // jsdom has no SVG path metrics. Uniform boxes must work without them.
  vi.stubGlobal('DOMMatrix', class {
    translate(e, f) { return { a: 1, b: 0, c: 0, d: 1, e, f } }
  })
  const node = document.createElement('section')
  for (const corner of ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft']) {
    node.style['border' + corner + 'Radius'] = radius + 'px'
  }
  node.style.borderTopLeftRadius = start + 'px'
  node.style.borderBottomRightRadius = end + 'px'
  node.style.border = border + 'px solid'
  node.getBoundingClientRect = () => ({ top: 17, left: 21, width, height })
  return (top, bottom) => {
    const settings = { source: 'shape', 'inset-top': top + 'px', 'inset-bottom': bottom + 'px' }
    return geometry(node, key => settings[key], { left: 10, top: 17 })
  }
}

test('rounded CSS insets on opposite sides of a long scroller give one stable visible rectangle', () => {
  const box = { height: 9340.5, width: 358, left: 16 }
  const visible = (top, a, b) => insetBox({ ...box, top }, key => key === 'inset-top' ? a : b)
  const start = visible(-905.53125, '932.281px', '7604.97px')
  expect(start).toEqual({ left: 16, top: 26.75, width: 358, height: 803.25 })
  expect(visible(-1001.53125, '1028.28px', '7508.97px')).toEqual(start)
  expect(visible(-4457.53125, '4484.28px', '4052.97px')).toEqual(start)
})
