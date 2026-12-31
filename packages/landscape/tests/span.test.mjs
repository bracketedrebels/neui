import { expect, test } from 'vitest'
import { solve, zones, step } from '../src/kernel.js'
import { trim } from '../src/intervals.js'
import { strokes } from '../src/rays.js'

test('raised loops span the centre even at high exterior load and grid-aligned seams', () => {
  for (const r of [45, 90, 165]) {
    const ring = circle(r)
    const field = sample([ring], 20)
    expect(field(0)).toBeCloseTo(8, 1)
    expect(field(r / 2)).toBeCloseTo(8, 1)
    expect(field(r + 60)).toBe(0)
  }
}, 20000)

test('both gap modes release the membrane progressively without a contact across the opening', () => {
  const ring = circle(60)
  const heights = [0, 0.125, 0.25, 0.5, 0.75].map((fraction) => {
    const range = fraction
      ? [
          [0, fraction / 2],
          [1 - fraction / 2, 1],
        ]
      : []
    const masked = sample([{ ...trim({ ...ring, masks: range }), outline: ring }])
    const cut = sample([{ ...trim({ ...ring, cuts: range }), outline: ring }])
    expect(masked(0)).toBeCloseTo(cut(0), 3)
    if (fraction >= 0.5) expect(masked(60)).toBeLessThan(3)
    return masked(0)
  })
  expect(heights[3]).toBeGreaterThan(4)
  expect(heights[3]).toBeLessThan(6)
  expect(heights.every((z, i) => !i || z < heights[i - 1])).toBe(true)
}, 20000)

test('interior contacts can still pin the field and the order of supports is immaterial', () => {
  const ring = circle(60)
  const pin = { z: -2, width: 9, segments: [[180, 165, 0, 30, 30, 0]] }
  const field = sample([ring, pin])
  expect(field(0)).toBe(0)
  expect(field(30)).toBeGreaterThan(0)
  expect(field(30)).toBeLessThan(8)
  expect(sample([pin, ring])(30)).toBeCloseTo(field(30), 3)
}, 20000)

function sample(items, sag = 10) {
  const { H, w, h, x, y, err, leak } = solve(zones(items, sag, 420, 420)[0])
  expect(leak).toBe(false)
  expect(err).toBeLessThan(0.0004)
  return (dx) => {
    const col = Math.round((180 + dx) / step) - x
    const row = 180 / step - y
    return col < 0 || col >= w || row < 0 || row >= h ? 0 : H[row * w + col]
  }
}

function circle(r) {
  let L = 0
  const segments = Array.from({ length: 96 }, (_, i) => {
    const a = (i * Math.PI) / 48,
      b = ((i + 1) * Math.PI) / 48
    const x = r * Math.cos(a),
      y = r * Math.sin(a)
    const u = r * Math.cos(b) - x,
      v = r * Math.sin(b) - y
    const d = Math.hypot(u, v)
    const s = L
    L += d
    return [180 + x, 180 + y, u, v, d, s]
  })
  return { segments, paths: strokes(segments), closed: true, width: 6, z: 8, L, geomKey: 'ring' }
}
