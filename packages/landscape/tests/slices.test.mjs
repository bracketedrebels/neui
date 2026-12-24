import { expect, test, vi } from 'vitest'
import { grooveBox } from '../src/boxes.js'
import { frameCache } from '../src/slices.js'

test('only the straight row stretches across a scrolling, changing viewport', () => {
  const { prepare, draw, clear } = scene()
  const { g, parts } = field()
  expect(prepare([g])).toEqual({ painted: true })
  expect(parts.map(p => [p.width, p.height])).toEqual([[256, 48], [256, 2], [256, 68]])
  expect(grooveBox(draw.mock.calls[0][0])).toEqual([64, 29.5, 60, 25.5, 15, 24, 64])
  expect(draw.mock.calls[0][0].lamps).toEqual([])
  g.source.box = [120, -30, 60, 65, 15]
  g.lamps[0].power = 2
  g.paths[1].start += 0.0001
  expect(prepare([g])).toEqual({ painted: false })
  expect(draw).toHaveBeenCalledTimes(1)
  g.paths[1].start += 4
  expect(prepare([g]).painted).toBe(true)
  expect(prepare([g], { angle: 90 }).painted).toBe(true)
  g.bevel = 2
  expect(prepare([g], { angle: 90 }).painted).toBe(true)
  clear()
  expect(parts.every(part => !part.width)).toBe(true)
})

test('intersections and mixed scenes go back to the shared overlay without duplicate grooves', () => {
  const { prepare, draw } = scene()
  const first = field(), next = field(150)
  prepare([first.g, next.g])
  expect(draw).toHaveBeenCalledTimes(2)
  next.g.source.box[1] = 125
  expect(prepare([first.g, next.g])).toBeNull()
  expect([...first.parts, ...next.parts].every(p => p.width === 0)).toBe(true)
  expect(prepare([first.g]).painted).toBe(true)
  expect(prepare([first.g, field(160, null).g])).toBeNull()
  expect(first.parts.every(p => p.width === 0)).toBe(true)
})

test('check every destination and the software strip bounds before touching the scene', () => {
  const { prepare, draw } = scene()
  const incomplete = field(160)
  incomplete.parts.pop()
  expect(prepare([field().g, incomplete.g])).toBeNull()
  const tiny = field(50, '2.5 2.5 4')
  tiny.g.source.box = [80, 50, 2.5, 10, 2.5]
  expect(prepare([{ ...tiny.g, box: tiny.g.source.box, closed: true }])).toBeNull()
  for (const cuts of ['x y z', '20 30 1', '20 500 4', '5 30 4']) {
    expect(prepare([field(50, cuts).g])).toBeNull()
  }
  expect(draw).not.toHaveBeenCalled()
})

function scene() {
  const cache = frameCache()
  const canvas = { width: 640, height: 480 }
  const draw = vi.fn()
  return {
    clear: cache.clear,
    draw,
    prepare: (items, settings) => cache.prepare(items, { sun: 1, ...settings }, canvas, 320, 240, draw),
  }
}

function field(y = 50, cuts = '20 30 4') {
  const parts = ['top', 'sides', 'bottom'].map(name => ({
    name, width: 0, getContext() { return { canvas: this, drawImage: vi.fn() } },
  }))
  const el = {
    contains: part => parts.includes(part),
    getAttribute: name => name === 'data-ls-slices' ? cuts : null,
    querySelector: selector => parts.find(part => selector === 'canvas[data-ls-slice="' + part.name + '"]'),
  }
  const g = {
    el, width: 2, bevel: 1, edge: 0.5, z: -2, L: 400, lamps: [{ power: 0 }],
    source: { box: [80, y, 60, 40, 15], closed: true },
    paths: [{ start: 0, end: 5 }, { start: 45, end: 400 }],
  }
  return { g, parts }
}
