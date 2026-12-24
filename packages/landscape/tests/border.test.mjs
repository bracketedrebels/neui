import { expect, it, vi } from 'vitest'
import { borderPath, geometry } from '../src/geometry.js'
import { borderSample, widthAt } from '../src/profile.js'

it('uses a common overlap factor, elliptical axes, percentages and independent edge insets', () => {
  const shape = borderPath(100, 100, ['75% 30px', '75px 30%', '0px', '0px'], [4, 10, 6, 8])
  expect(shape.d).toContain('M50 2H50A45 18 0 0 1 95 20')
  expect(shape.d).toContain('V97H4V20A46 18 0 0 1 50 2Z')
  const mixed = borderPath(200, 80, ['0px', 'calc(25% - 5px) 25%', '0px', '0px'], [4, 10, 6, 0])
  expect(mixed.d).toContain('M0 2H155A40 18 0 0 1 195 20')
  expect(mixed.box).toBeUndefined()
})

it('interpolates along each arc using the same signed profile as free ends, even after cuts', () => {
  const g = borderPath(200, 100, Array(4).fill('24px'), [4, 16, 8, 0])
  const [start, end] = g.turns[0]
  const middle = (start + end) / 2
  expect(widthAt(g, 0)).toBe(4)
  expect(widthAt(g, middle)).toBeCloseTo(10)
  expect(widthAt(g, end)).toBe(16)
  expect(widthAt(g, g.turns[2][1])).toBe(0)
  expect(widthAt(g, g.turns[3][1])).toBe(4)
  expect(widthAt({ ...g, shape: 1 }, middle)).toBeCloseTo(4 + 12 * Math.sqrt(0.75))
  expect(widthAt({ ...g, shape: -1 }, middle)).toBeCloseTo(16 - 12 * Math.sqrt(0.75))
  expect(borderSample({ ...g, paths: [{ start: 0 }, { start }] }, [0, middle + 1, 1, 0], 0, {})).toBeCloseTo(10)
})

it('updates the profile even when the maximum width stays fixed and respects a uniform override', () => {
  vi.stubGlobal('DOMMatrix', class {
    translate(e, f) { return { a: 1, b: 0, c: 0, d: 1, e, f } }
  })
  try {
    const node = document.createElement('div')
    document.body.append(node)
    node.style.cssText = 'border: 8px solid transparent; border-left-width: 2px'
    node.getBoundingClientRect = () => ({ top: 0, left: 0, width: 120, height: 60 })
    const measure = width => geometry(node, key => ({ source: 'shape', width })[key], { left: 0, top: 0 })
    const first = measure('auto')
    expect(widthAt(first, first.L - 8)).toBe(2)
    node.style.borderLeftWidth = '5px'
    const second = measure('auto')
    expect(second.geomKey).not.toEqual(first.geomKey)
    expect(widthAt(second, second.L - 8)).toBe(5)
    expect(widthAt(measure('3px'), second.L - 8)).toBe(3)
  } finally {
    document.body.replaceChildren()
    vi.unstubAllGlobals()
  }
})
