import { expect, test } from 'vitest'
import { prepareGeometry } from '../src/pipeline.js'
import sticky from '../src/plugins/sticky.js'

test('logical sides follow writing mode and direction', () => {
  const values = { 'inline-start': '12px', 'block-start': '20px' }
  expect(project(values).bounds).toEqual({ left: 12, top: 20, width: 388, height: 480 })
  expect(project(values, 'horizontal-tb', 'rtl').bounds).toEqual({ left: -100, top: 20, width: 388, height: 480 })
  expect(project(values, 'vertical-rl', 'rtl').bounds).toEqual({ left: -100, top: -100, width: 380, height: 488 })
  expect(project(values, 'vertical-lr').bounds).toEqual({ left: 20, top: 12, width: 380, height: 488 })
  expect(project(values, 'sideways-lr').bounds).toEqual({ left: 20, top: -100, width: 380, height: 488 })
})

test('logical auto replaces physical defaults and axes remain independent', () => {
  expect(project({ 'block-start': 'auto', top: '9px' }).bounds).toEqual(bounds)
  expect(project({ 'inline-start': '0px', 'inline-end': '10px' }).bounds).toEqual({ ...bounds, left: 0, width: 290 })
  expect(project({ 'block-start': '300px', 'block-end': '100px' }).bounds).toEqual(bounds)
})

test('correction supports zero, fractional strength and overshoot', () => {
  for (const [strength, top] of [[0, -100], [0.5, -50], [1, 0], [1.5, 50], [-1, -200]]) {
    expect(project({ strength: String(strength), 'block-start': '0px' }).bounds).toEqual({ ...bounds, top, height: 500 - top })
  }
})

test('one end deforms, two pinned ends share a viewport reference', () => {
  const single = project({ 'block-start': '10px' })
  expect(single.deforms).toEqual({ y: true })
  expect(single.bounds).toEqual({ ...bounds, top: 10, height: 490 })
  const both = project({ 'block-start': '10px', 'block-end': '10px' })
  expect(both.attachment).toEqual({ x: 0, y: 1 })
  expect(both.deforms).toEqual({})
  expect(both.bounds).toEqual({ ...bounds, top: 10, height: 380 })
})

test('projection retains both endpoints and the original speed', () => {
  const attachment = { x: 0, y: 0.25 }
  const both = project({}, 'horizontal-tb', 'ltr', attachment)
  expect(both.spans).toEqual({ y: { start: -100, end: 500, min: 0, max: 400, speed: 0.75 } })
  expect(both.attachment.y).toBe(1)
  expect(attachment.y).toBe(0.25)
})

const bounds = { left: -100, top: -100, width: 500, height: 600 }
const prepare = prepareGeometry([sticky({ marker: 'ls-sticky' })])

function project(inputs, writingMode = 'horizontal-tb', direction = 'ltr', attachment) {
  const properties = Object.fromEntries(Object.entries(inputs).map(([k, v]) => ['--ls-sticky-' + k, v]))
  const shape = { kind: 'rectangle', bounds, markers: ['ls-sticky'], properties, writingMode, direction, attachment }
  return prepare({ frame: {}, viewport: { width: 300, height: 400 }, shapes: [shape] })[0]
}
