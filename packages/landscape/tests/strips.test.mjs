import { expect, test } from 'vitest'
import { paintStrips } from '../src/strips.js'

const shape = {
  source: { closed: true, box: [180, 110, 150, 90, 24] },
  paths: [{ start: 0, end: 36 }, { start: 122, end: 920 }],
  L: 920, z: -1.6, width: 2, bevel: 1, edge: 0.48,
}

test('recessed frames keep the caption clear, render caps and both walls, and skip their interior', () => {
  const { ctx, alpha, pixels } = surface(720, 440)
  expect(paintStrips(ctx, [shape], 0.5, -0.7, -0.7, 1.65)).toBe(true)
  expect(pixels()).toBeLessThan(720 * 440 / 5)
  expect(alpha(160, 38)).toBeGreaterThan(0)
  expect(alpha(181, 40)).toBeGreaterThan(0)
  expect(alpha(252, 40)).toBe(0)
  expect(alpha(350, 40)).toBeGreaterThan(0)
  expect(alpha(58, 210)).toBeGreaterThan(0)
  expect(alpha(61, 210)).toBeGreaterThan(0)
  expect(alpha(660, 210)).toBeGreaterThan(0)
  expect(alpha(252, 399)).toBeGreaterThan(0)
  expect(alpha(60, 40)).toBe(0)
  expect(alpha(74, 54)).toBeGreaterThan(0)
})

test('the square corner has two separate round caps and a smaller action radius opposite', () => {
  const { ctx, alpha } = surface(720, 440)
  const g = { ...shape, source: { closed: true, box: [180, 110, 150, 90, 24, true, 9] },
    paths: [{ start: 16, end: shape.L - 8 }] }
  expect(paintStrips(ctx, [g], 0.5, -0.7, -0.7, 1.65)).toBe(true)
  expect(alpha(60, 40)).toBe(0)
  expect(alpha(60, 48)).toBe(0)
  expect(alpha(60, 55)).toBeGreaterThan(0)
  expect(alpha(60, 61)).toBeGreaterThan(0)
  expect(alpha(78, 40)).toBe(0)
  expect(alpha(91, 40)).toBeGreaterThan(0)
  expect(alpha(94, 40)).toBeGreaterThan(0)
  expect(alpha(74, 54)).toBe(0)
  expect(alpha(654, 394)).toBeGreaterThan(0)
  expect(alpha(646, 386)).toBe(0)
})

test('partially visible frames clip to the canvas, and overlapping or unsupported cuts fall back before painting', () => {
  const { ctx, alpha, pixels } = surface(80, 60)
  expect(paintStrips(ctx, [shape, shape], 1, -0.7, -0.7, 1)).toBe(false)
  expect(paintStrips(ctx, [shape, { ...shape, end: 2 }], 1, -0.7, -0.7, 1)).toBe(false)
  expect(pixels()).toBe(0)
  const frame = { ...shape, closed: true, box: [0, 0, 30, 50, 20] }
  expect(paintStrips(ctx, [frame], 1, -0.7, -0.7, 1)).toBe(true)
  expect(alpha(30, 1)).toBeGreaterThan(0)
  expect(alpha(1, 50)).toBeGreaterThan(0)
})

function surface(width, height) {
  const buffer = new Uint8ClampedArray(width * height)
  let pixels = 0
  return {
    ctx: {
      canvas: { width, height },
      createImageData: (w, h) => ({ w, h, data: new Uint8ClampedArray(4 * w * h) }),
      putImageData({ w, h, data }, x, y) {
        expect(x >= 0 && y >= 0 && x + w <= width && y + h <= height).toBe(true)
        pixels += w * h
        for (let j = 0; j < h; j++)
          for (let i = 0; i < w; i++) buffer[(y + j) * width + x + i] = data[4 * (j * w + i) + 3]
      },
    },
    pixels: () => pixels,
    alpha: (x, y) => buffer[y * width + x],
  }
}
