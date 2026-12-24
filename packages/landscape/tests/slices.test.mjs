import { expect, test, vi } from 'vitest'
import { grooveBox } from '../src/boxes.js'
import { modify } from '../src/intervals.js'
import { frameCache, pinnedLamps } from '../src/slices.js'

test('only the straight row stretches across a scrolling, changing viewport', () => {
  const { prepare, draw, clear, crops, encode } = scene()
  const { g, styles } = field()
  styles.set('--ls-frame-bottom', 'none')
  expect(prepare([g])).toEqual({ painted: true })
  expect(crops).toEqual([[256, 48], [256, 2], [256, 68]])
  expect(Object.fromEntries(styles)).toEqual({
    '--ls-frame-top': 'url("data:image/png;base64,1")',
    '--ls-frame-sides': 'url("data:image/png;base64,2")',
    '--ls-frame-bottom': 'url("data:image/png;base64,3")',
  })
  expect(grooveBox(draw.mock.calls[0][0])).toEqual([64, 29.5, 60, 25.5, 15, 24, 64])
  expect(draw.mock.calls[0][0].lamps).toEqual([])
  g.source.box = [120, -30, 60, 65, 15]
  g.lamps[0].power = 2
  g.paths[1].start += 0.0001
  expect(prepare([g])).toEqual({ painted: false })
  expect(prepare([g], {}, 260.2)).toEqual({ painted: false })
  expect(draw).toHaveBeenCalledTimes(1)
  expect(encode).toHaveBeenCalledTimes(3)
  g.paths[1].start += 4
  expect(prepare([g]).painted).toBe(true)
  expect(prepare([g], { angle: 90 }).painted).toBe(true)
  g.bevel = 2
  expect(prepare([g], { angle: 90 }).painted).toBe(true)
  clear()
  expect(Object.fromEntries(styles)).toEqual({ '--ls-frame-bottom': 'none' })
})

test('returning owners reuse the last material and restore the current inline values on exit', () => {
  const { prepare, encode, clear } = scene()
  const { g, styles } = field()
  prepare([g])
  const first = new Map(styles)
  prepare([])
  expect(styles.size).toBe(0)
  styles.set('--ls-frame-top', 'none')
  expect(prepare([g]).painted).toBe(false)
  expect(styles).toEqual(first)
  expect(encode).toHaveBeenCalledTimes(3)
  prepare([])
  expect(prepare([g], { sun: 2 }).painted).toBe(true)
  expect(encode).toHaveBeenCalledTimes(6)
  clear()
  expect(Object.fromEntries(styles)).toEqual({ '--ls-frame-top': 'none' })
})

test('intersections and mixed scenes go back to the shared overlay without duplicate grooves', () => {
  const { prepare, draw } = scene()
  const first = field(), next = field(150)
  prepare([first.g, next.g])
  expect(draw).toHaveBeenCalledTimes(2)
  next.g.source.box[1] = 125
  expect(prepare([first.g, next.g])).toBeNull()
  expect(first.styles.size + next.styles.size).toBe(0)
  expect(prepare([first.g]).painted).toBe(false)
  expect(first.styles.size).toBe(3)
  expect(prepare([first.g, field(160, null).g])).toBeNull()
  expect(first.styles.size).toBe(0)
})

test('check every freeze request and the software strip bounds before touching the scene', () => {
  const { prepare, draw } = scene()
  const incomplete = field(160)
  incomplete.g.frozen.pop()
  expect(prepare([field().g, incomplete.g])).toBeNull()
  const tiny = field(50, '2.5 2.5 4')
  tiny.g.source.box = [80, 50, 2.5, 10, 2.5]
  expect(prepare([{ ...tiny.g, box: tiny.g.source.box, closed: true }])).toBeNull()
  for (const cuts of ['x y z', '20 30 1', '20 500 4', '5 30 4']) {
    expect(prepare([field(50, cuts).g])).toBeNull()
  }
  expect(draw).not.toHaveBeenCalled()
})

test('freeze reads CSS lengths without changing the source passed to the solver', () => {
  const modifier = [{ kind: 'freeze', marker: 'ls-freeze' }]
  const base = { el: { classList: { contains: name => name === 'ls-freeze' } }, L: 30, segments: [] }
  const read = key => ({ 'freeze-top': '24px', 'freeze-bottom': '25.5px', 'freeze-pad': '4px' })[key]
  const shape = modify(base, read, modifier)
  expect(shape.frozen).toEqual([24, 25.5, 4])
  expect(shape.segments).toBe(base.segments)
  expect(base).not.toHaveProperty('frozen')
  expect(modify(base, read, [{ ...modifier[0], marker: 'another' }])).toBe(base)
})

test('only the motion of the far end is immaterial to a pinned light', () => {
  const { g } = field()
  function lamps(height, side, shift = 0) {
    const L = 400 + height * 2
    const box = [80, 50 + (side === 'top' ? height : -height) / 2, 60, 40 + height / 2, 15]
    const positions = side === 'top' ? [95, L - 20] : [L / 2 - 20, L / 2 + 95]
    return { ...g, L, box, closed: true,
      lamps: positions.map(at => ({ at: (at + shift) / L, len: 10 / L, power: 1 })) }
  }
  for (const side of ['top', 'bottom']) {
    const shape = lamps(0, side)
    const key = pinnedLamps(shape, side)
    expect(key).not.toBeNull()
    expect(pinnedLamps(lamps(54, side), side)).toEqual(key)
    expect(pinnedLamps(lamps(54, side, 1), side)).not.toEqual(key)
    expect(pinnedLamps(shape, side === 'top' ? 'bottom' : 'top')).toBeNull()
    shape.lamps[0].power = 2
    expect(pinnedLamps(shape, side)).not.toEqual(key)
  }
})

test('a corner cut keeps both caps and anchored lamps stable while the viewport changes', () => {
  const { g } = field()
  const { prepare, draw } = scene()
  const shape = (h, br = 9) => {
    const r = 15
    const L = 2 * (120 + h) - (2 - Math.PI / 2) * (2 * r + br)
    const start = 13 + h * 0.000001
    return {
      ...g, L, paths: [{ start, end: L - 7 }],
      source: { closed: true, box: [80, 10 + h / 2, 60, h / 2, r, true, br] },
      lamps: [130, L - 20].map(at => ({ at: at / L, len: 8 / L, power: 1 })),
    }
  }
  const first = shape(80)
  expect(prepare([first])).toEqual({ painted: true })
  expect(grooveBox(draw.mock.calls[0][0])).toEqual([64, 29.5, 60, 25.5, 15, 13, 7, true, 9])
  const next = shape(171)
  expect(prepare([next])).toEqual({ painted: false })
  const key = pinnedLamps(first, 'top')
  expect(key).not.toBeNull()
  expect(pinnedLamps(next, 'top')).toEqual(key)
  expect(pinnedLamps(next, 'bottom')).toBeNull()
  expect(prepare([shape(171, 10)])).toEqual({ painted: true })
  expect(draw).toHaveBeenCalledTimes(2)
})

function scene() {
  const crops = []
  const encode = vi.fn(() => 'data:image/png;base64,' + crops.length)
  const swatch = {
    canvas: { toDataURL: encode },
    drawImage() { crops.push([this.canvas.width, this.canvas.height]) },
  }
  const cache = frameCache(swatch)
  const draw = vi.fn()
  return {
    clear: cache.clear,
    draw, crops, encode,
    prepare(items, settings, height = 240) {
      const canvas = { width: 640, height: Math.round(height * 2) }
      return cache.prepare(items, { sun: 1, ...settings }, canvas, 320, height, draw)
    },
  }
}

function field(y = 50, cuts = '20 30 4') {
  const styles = new Map()
  const style = {
    getPropertyValue: name => styles.get(name) || '',
    setProperty: (name, value) => value ? styles.set(name, value) : styles.delete(name),
  }
  const g = {
    el: { style }, frozen: cuts?.split(' ').map(Number),
    width: 2, bevel: 1, edge: 0.5, z: -2, L: 400, lamps: [{ power: 0 }],
    source: { box: [80, y, 60, 40, 15], closed: true },
    paths: [{ start: 0, end: 5 }, { start: 45, end: 400 }],
  }
  return { g, styles }
}
