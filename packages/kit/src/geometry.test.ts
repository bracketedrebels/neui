import { expect, test } from 'vitest'
import { contour, visibleRidge } from './geometry.js'

test('label and lamps share the uncut perimeter even when the field shrinks', () => {
  const width = 300, height = 220, radius = 24
  const path = contour({ width, height, radius })
  const length = 2 * (width + height - 4 * radius) + 2 * Math.PI * radius
  const distance = (v: string) => parseFloat(v) * length / 100
  expect(distance(path.gapAt)).toBe(0)
  expect(distance(path.gapLength)).toBe(0)
  const { rightAt, leftAt, span } = path.lights(height / 2, 48)
  expect(distance(span)).toBeCloseTo(48)
  expect(distance(leftAt) - distance(rightAt)).toBeCloseTo(length / 2)
  expect(path.lights(-300, 48).span).toBe('0%')
  expect(path.lights(600, 48).span).toBe('0%')
  expect(contour({ width: 40, height: 40, radius: 25 }).gapLength).toBe('0%')
})

test('the notch runs up the left rail and across the top while both lamps stay level', () => {
  const width = 300, height = 220, radius = 43, actionRadius = 23
  const caption = { right: 164, drop: 9 }
  const path = contour({ width, height, radius, actionRadius, caption })
  const length = 2 * (width + height) - (2 - Math.PI / 2) * (2 * radius + actionRadius)
  const distance = (v: string) => parseFloat(v) * length / 100
  expect(distance(path.gapAt)).toBeCloseTo(length - 9)
  expect(distance(path.gapLength)).toBeCloseTo(173)
  const { rightAt, leftAt, span } = path.lights(92, 48)
  expect(distance(span)).toBeCloseTo(48)
  expect(distance(leftAt)).toBeCloseTo(length - 92 - 24)
  expect(distance(rightAt)).toBeCloseTo(width - radius + Math.PI * radius / 2 + 92 - radius - 24)
})

test('both edges release at one capsule and never stretch a shorter field', () => {
  const view = (top: number, height = 220, header = 12) =>
    visibleRidge({ top, height, upper: 40, lower: 740, header, footer: 44, radius: 40 })
  expect(view(-50)).toEqual({ start: 40, end: 170, minimum: 80 })
  expect(view(-120)).toEqual({ start: 20, end: 100, minimum: 80 })
  expect(view(600)).toEqual({ start: 600, end: 740, minimum: 80 })
  expect(view(680)).toEqual({ start: 680, end: 760, minimum: 80 })
  expect(view(680, 60)).toEqual({ start: 680, end: 740, minimum: 60 })
  expect(view(-120, 220, 68)).toEqual({ start: -12, end: 100, minimum: 112 })
})
