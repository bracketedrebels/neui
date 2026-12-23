import { expect, test } from 'vitest'
import { insetBox } from '../src/geometry.js'
import { policy } from '../src/policy.mjs'

test('shape insets shorten the measured box without shifting its horizontal coordinates', () => {
  const box = { top: -50, left: 21, height: 200, width: 140 }
  const read = key => key === 'inset-top' ? '62.5px' : '20px'
  expect(insetBox(box, read)).toEqual({ top: 12.5, left: 21, height: 117.5, width: 140 })
  expect(insetBox(box, () => '-1px')).toBe(box)
  expect(insetBox(box, () => '100px')).toBeNull()
  expect(policy({ 'inset-top': '12px' }).fixed['inset-top']).toBe('12px')
  expect(() => policy({ 'inset-bottom': '12' })).toThrow()
})
