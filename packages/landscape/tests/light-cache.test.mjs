import { test } from 'vitest'
import assert from 'node:assert/strict'
import { pathMetrics } from '../src/geometry.js'
import { contourCells, lightInterval, reserveSections } from '../src/light-cache.js'

const path = pathMetrics([
  [0, 0],
  [75, 0],
  [75, 23],
  [0, 23],
])
const cells = contourCells(path)
test('a moving arc conserves its energy across partial cells, corners and the perimeter seam', () => {
  for (const length of [0.0001, 0.32, 0.997, 1]) {
    for (const at of [-0.2, 0, 0.13, 0.998, 1.2]) {
      const covered = lightInterval(cells, at, length).reduce(
        (sum, p) => sum + ((p.left + p.right) * p.cell.span) / 2,
        0,
      )
      assert.ok(Math.abs(covered - path.length * length) < 1e-6)
    }
  }
  assert.deepEqual(lightInterval(cells, 0.2, 1), lightInterval(cells, 0.93, 1))
})

test('the partial-cell integral reproduces a linear response and stays nonnegative beside an occluder', () => {
  const cell = { at: 0, length: 1, span: 16, index: 0 }
  for (let start = 0; start < 0.9; start += 0.031) {
    for (const width of [0.003, 0.097]) {
      const [p] = lightInterval([cell], start, width)
      const energy = (l, r) =>
        p.left * l + p.right * r + p.moment * Math.min(2 * Math.min(l, r), Math.max(-2 * Math.min(l, r), r - l))
      // f(t) = 2 + t. Half-cell averages are 2.25 and 2.75.
      assert.ok(Math.abs(energy(2.25, 2.75) / 2 - width * (2 + start + width / 2)) < 1e-9)
      assert.ok(energy(0, 9) >= 0 && energy(14, 0) >= 0)
    }
  }
})

test('no baked interval straddles a sharp corner or a disconnected glyph subpath', () => {
  const other = pathMetrics([
    [100, 4],
    [150, 4],
    [150, 60],
    [100, 60],
  ])
  const compound = {
    edges: [...path.edges, ...other.edges],
    length: path.length + other.length,
    lengths: [...path.lengths, ...other.lengths.slice(1).map((v) => path.length + v)],
  }
  const split = contourCells(compound)
  for (const knot of compound.lengths.slice(0, -1)) {
    assert.ok(split.some((cell) => Math.abs(cell.at * compound.length - knot) < 1e-6))
  }
  assert.ok(split.every((cell) => cell.span <= 24))
})

test('a wrapped arc can reference a tile twice while the atlas evicts only unpinned inputs', () => {
  const resident = new Map()
  reserveSections(resident, 3, ['old', 'keep', 'orphan'])
  const chosen = reserveSections(resident, 3, ['next', 'keep', 'last', 'next'])
  assert.deepEqual(
    chosen.map((cell) => cell.fresh),
    [true, false, true, false],
  )
  assert.equal(chosen[0].index, chosen[3].index)
  assert.deepEqual(new Set(chosen.map((cell) => cell.index)), new Set([0, 1, 2]))
  assert.deepEqual([...resident.keys()].sort(), ['keep', 'last', 'next'])
})

test('small rounded contours keep enough optical intervals as the spatial probe density changes', () => {
  const ring = pathMetrics(Array.from({ length: 48 }, (_, i) => {
    const angle = 2 * Math.PI * i / 48
    return [12 * Math.cos(angle), 12 * Math.sin(angle)]
  }))
  const intervals = contourCells(ring)
  assert.ok(intervals.length >= 14)
  assert.ok(intervals.every((cell) => cell.span <= ring.length / 14 + 1e-8))
  assert.deepEqual(contourCells({ edges: [], lengths: [], length: 0 }), [])
})
