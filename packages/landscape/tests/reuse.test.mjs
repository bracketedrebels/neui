import { expect, it, vi } from 'vitest'
import { rasterKey } from '../src/atlas.js'
import { straightPath } from '../src/cubic.js'
import { geometry } from '../src/geometry.js'
import { exclude } from '../src/intervals.js'
import { distances, layout } from '../src/material.js'

it('retains the original arc and cut topology across translations without mutating earlier frames', () => {
  const measure = fixture()
  const a = measure(20), b = measure(31.5)
  expect(b.localSegments).toBe(a.localSegments)
  expect(b.paths).toBe(a.paths)
  expect(b.geomKey).not.toBe(a.geomKey)
  expect(b.L).toBe(a.L)
  expect(b.segments[0][1] - a.segments[0][1]).toBe(11.5)
  expect(b.segments[0].slice(2)).toEqual(a.segments[0].slice(2))
  const cut = g => exclude(g, [[0, 0.07], [0.96, 1]])
  const x = cut(a), y = cut(b)
  expect(y.paths).toBe(x.paths)
  expect(y.segments).toHaveLength(x.segments.length)
  y.segments.forEach((s, i) => {
    expect(s[1] - x.segments[i][1]).toBeCloseTo(11.5)
    expect(s.slice(2)).toEqual(x.segments[i].slice(2))
  })
  expect(cut(b).segments).toBe(y.segments)
  expect(exclude(b, [[0, 0.2]]).shapeKey).not.toBe(y.shapeKey)
})

it('stretches walls without resampling the corners and updates downstream distances', () => {
  const measure = fixture()
  const a = measure(20)
  const sin = vi.spyOn(Math, 'sin')
  try {
    const b = measure(20, 200)
    expect(sin).not.toHaveBeenCalled()
    expect(b.L - a.L).toBeCloseTo(200)
    expect(b.segments.length).toBe(a.segments.length)
    expect(b.shapeKey).not.toBe(a.shapeKey)
    expect(b.segments.at(-1)[1] - a.segments.at(-1)[1]).toBeCloseTo(100)
  } finally { sin.mockRestore() }
})

it('reuses distance data only for equivalent tile pixels', () => {
  const measure = fixture()
  const cache = new WeakMap()
  const tile = (g, w = 500) => {
    const items = [g]
    const atlas = layout(items, 500, w, w, 4096)
    return [rasterKey(items, atlas, 500 / w), distances(items, 500, 500, w, w, 4096, cache).tiles[0].data]
  }
  const [key, data] = tile(measure(30))
  const [shifted, same] = tile(measure(35))
  expect(shifted).toBe(key)
  expect(same).toBe(data)
  for (const [next, pixels] of [tile(measure(35.25)), tile(measure(-25)), tile(measure(30, 104)),
    tile(exclude(measure(30), [[0.1, 0.3]])), tile(measure(30), 625)]) {
    expect(next).not.toBe(key)
    expect(pixels).not.toBe(data)
  }
})

it('collapses a straight SVG run only when its parameters advance monotonically', () => {
  const parts = []
  expect(straightPath('M0 0 L50 100', parts)).toBe(true)
  expect(straightPath('M0 0 C0 0 25 50 50 100', parts)).toBe(true)
  expect(parts).toEqual(Array(2).fill([0, 0, 50, 100, false]))
  for (const d of ['M0 0 C70 0 -30 0 50 0', 'M0 0 C10 1 40 0 50 0', 'M0 0 L0 0', 'M0 0 L5 5 Z'])
    expect(straightPath(d, parts)).toBe(false)
})

function fixture() {
  const el = document.createElement('div')
  el.style.borderTopRightRadius = '17px 19px'
  el.style.borderBottomLeftRadius = '14px'
  return (top, height = 100) => {
    el.getBoundingClientRect = () => ({ top, left: 40, width: 120, height })
    const g = geometry(el, k => ({ source: 'shape', width: '2px' })[k], { left: 0, top: 0 })
    return { ...g, bevel: 1, lamps: [] }
  }
}
