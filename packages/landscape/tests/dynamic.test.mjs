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

test('sparse scenes keep the index across the eight-to-nine boundary and dense small scenes skip it', () => {
  const tiles = Array.from({ length: 9 }, (_, i) => ({ x: 0, y: i * 32, tw: 96, th: 32 }))
  for (const count of [2, 4, 7, 8, 9]) {
    const grid = screenGrid(tiles.slice(0, count), 96, 256, 1024)
    assert.ok(grid)
    for (let i = 0; i < 24; i++) {
      const row = Math.floor(i / 3)
      assert.equal(grid.data[i * 8], row < count ? row + 1 : 0)
      assert.equal(grid.data[i * 8 + 1], 0)
    }
  }
  const full = { x: 0, y: 0, tw: 96, th: 256 }
  assert.equal(screenGrid(Array(8).fill(full), 96, 256, 1024), null)
  assert.equal(screenGrid([full, tiles[0]], 96, 256, 1024), null)
  assert.ok(screenGrid([full, { ...full, y: 300 }], 96, 256, 1024))
  assert.equal(screenGrid(tiles.slice(0, 7), 96, 256, 5), null)
})
