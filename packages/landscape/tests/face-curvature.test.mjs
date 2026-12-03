import { expect, test } from 'vitest'
import { makeTerrain } from '../src/preview-terrain.js'

const material = { tension: 0.58, maxFaceCurvature: 0.55 }
const size = 177, center = 88
const squircle = {
  x: center + 0.5, y: center + 0.5, w: 140, h: 108, e: 12, curve: -0.5, bevel: 3,
  widths: [12, 12, 12, 12], radii: Array(4).fill([32, 32]), cornerExponent: 4, rim: false, backed: true,
}
function heights(actor) {
  const { z } = makeTerrain([actor], material, size, size, size, size)
  return (x, y) => z[(center + y) * size + center + x]
}

test.each([[12, -0.5], [12, 1], [-12, -1], [-12, 1]])(
  'the squircle face has continuous slopes at elevation %s and curvature %s',
  (e, curve) => {
    const z = heights({ ...squircle, e, curve })
    expect(z(0, 0)).toBeCloseTo(e + Math.abs(e) * curve * material.maxFaceCurvature, 5)
    let largestChange = 0
    // Cross both the straight-side bisectors and the four local corner origins.
    for (let y = -40; y <= 40; y++) {
      for (let x = -56; x <= 56; x++) {
        const twice = 2 * z(x, y)
        largestChange = Math.max(largestChange,
          Math.abs(z(x - 1, y) + z(x + 1, y) - twice),
          Math.abs(z(x, y - 1) + z(x, y + 1) - twice))
      }
    }
    expect(largestChange).toBeLessThan(0.01)
    const flat = heights({ ...squircle, e, curve: 0 })
    for (const x of [67, 68, 69, 70, 71, 76]) expect(z(x, 0)).toBe(flat(x, 0))
  },
)

test('a circular contact keeps its radial parabola up to the bevel', () => {
  const z = heights({ ...squircle, w: 100, h: 100, radii: Array(4).fill([50, 50]), cornerExponent: 2 })
  for (const [x, y] of [[0, 0], [30, 0], [18, 24], [0, -30], [47, 0]]) {
    const face = 1 - (x * x + y * y) / 47 ** 2
    expect(z(x, y)).toBeCloseTo(12 - 6 * material.maxFaceCurvature * face, 5)
  }
})

test('each corner of an asymmetric face follows its own inset radius', () => {
  const actor = { ...squircle, radii: [[32, 24], [0, 0], [20, 10], [0, 0]], cornerExponent: 3 }
  const z = heights(actor), flat = heights({ ...actor, curve: 0 })
  const delta = (x, y) => z(x, y) - flat(x, y)
  // Two sharp corners, one superelliptic cutout and the full central face.
  expect(delta(62, -47)).toBeLessThan(0)
  expect(delta(-62, 47)).toBeCloseTo(delta(62, -47), 5)
  expect(delta(-66, -50)).toBe(0)
  expect(delta(0, 0)).toBeCloseTo(-6 * material.maxFaceCurvature)
  const collapsed = { ...squircle, w: 16, bevel: 8 }
  expect(heights(collapsed)(0, 0)).toBe(heights({ ...collapsed, curve: 0 })(0, 0))
})
