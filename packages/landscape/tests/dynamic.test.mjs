import assert from 'node:assert/strict'
import { test } from 'vitest'
import { sampleCubic } from '../src/cubic.js'
import { screenGrid } from '../src/grid.js'

test('cubic samples follow arc length, including nonuniform speed and exact endpoints', () => {
  const parts = []
  assert.ok(sampleCubic('M0 0 C0 0 0 0 100 0', 10, parts))
  assert.equal(parts.length, 10)
  parts.forEach(([x, y, u, v], i) => {
    assert.ok(Math.abs(x - 10 * i) < 1e-8 && Math.abs(u - 10 * (i + 1)) < 1e-8)
    assert.equal(y + v, 0)
  })
  assert.ok(sampleCubic('M0 0 C0 100 100 100 100 0', 20, parts))
  assert.ok(Math.hypot(parts[19][2] - 50, parts[19][3] - 75) < 0.005)
  assert.deepEqual(parts.at(-1).slice(2), [100, 0, false])
  for (const d of ['M0 0 c1 2 3 4 5 6', 'M0 0 C1 2 3 4 5 6 Z', 'M0 0 C0 0 0 0 0 0']) {
    assert.equal(sampleCubic(d, 1, parts), false)
  }
  assert.equal(parts.length, 30)
})

test('screen cells preserve order, clip at viewport edges and fall back for dense overlaps', () => {
  const tile = { x: 0, y: 0, tw: 32, th: 32 }
  const tiles = Array(9).fill(tile)
  tiles.push({ ...tile, x: 31, y: 31 }, { ...tile, x: 80 }, { ...tile, x: 50, y: 55 })
  const { data } = screenGrid(tiles, 64, 64, 1024)
  assert.equal(data[0], -1)
  assert.deepEqual([...data.slice(8, 10)], [10, 0])
  assert.deepEqual([...data.slice(16, 18)], [10, 0])
  assert.deepEqual([...data.slice(24, 27)], [10, 12, 0])
  assert.equal(screenGrid([tile], 64, 64, 1024), null)
  assert.equal(screenGrid(tiles, 1024, 1024, 16), null)
})
