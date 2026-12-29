import { discretize } from '../src/discretize.js'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import { delay, map } from 'rxjs'
import { prepareGeometry } from '../src/pipeline.js'
import { describe, pathData } from '../src/descriptor.js'
import { borderPath, geometry } from '../src/geometry.js'
import sticky from '../src/plugins/sticky.js'
import { gap, stickyGeometry } from '../vite.mjs'
import { registry } from '../src/modules.mjs'

test('registered native inputs drive a single sticky rectangle before compilation', () => {
  const el = document.createElement('section')
  document.body.append(el)
  el.className = 'ls-sticky'
  el.style.cssText = '--ls-sticky-top: 40px; --ls-sticky-bottom: 12px; border-top-right-radius: 15px 20px'
  el.getBoundingClientRect = () => ({ top: -400, left: 0, width: 300, height: 14000 })
  const shape = describe(el, () => 'shape', [
    { marker: 'ls-sticky', properties: ['--ls-sticky-top', '--ls-sticky-bottom'] },
  ])
  const scene = { frame: {}, viewport: { height: 800 }, shapes: [shape] }
  const run = prepareGeometry([sticky({ marker: 'ls-sticky' })])
  const [result] = run(scene)
  assert.deepEqual(result.bounds, { top: 40, left: 0, width: 300, height: 748 })
  assert.equal(shape.bounds.height, 14000)
  assert.equal(result.corners[1].y, '20px')
  assert.throws(() => prepareGeometry([{ beforeGeometry: delay(1) }])(scene), /synchronous/)
  assert.throws(() => prepareGeometry([{ beforeGeometry: map((s) => ({ ...s, shapes: [] })) }])(scene))
  el.remove()
})
test('command groups retain relative operations and exponents', () => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  el.setAttribute('d', 'M1e-3 0l100 0Z')
  el.getBoundingClientRect = () => ({ top: 0, left: 0, width: 100, height: 10 })
  const shape = describe(el, () => 'path')
  assert.equal(shape.commands.length, 3)
  assert.equal(pathData(shape), 'M1e-3 0l100 0Z')
  assert.equal(pathData({ ...shape, commands: shape.commands.slice(0, 2) }), 'M1e-3 0 l100 0')
})
test('non-round corners bypass circular box shortcut', () => {
  const build = (type) => borderPath(100, 80, Array(4).fill('16px'), Array(4).fill(2), Array(4).fill(type))
  assert.ok(build('round').box)
  assert.equal(build('bevel').box, undefined)
  assert.notEqual(build('superellipse(2)').length, build('bevel').length)
})
test('only enabled modules contribute CSS, runtime imports and prefixed markers', () => {
  const files = registry([gap('second'), stickyGeometry()])
  assert.match(files.native, /@property --ls-second-at/)
  assert.doesNotMatch(files.native, /@utility|--ls-gap-at/)
  assert.match(files.client('tw:'), /tw:ls-second/)
  assert.doesNotMatch(registry([]).client(''), /sticky|gap/)
})

test('round and computed superellipse(1) share the analytic ring and cached segments', () => {
  const el = document.createElement('div')
  const bounds = { top: 0, left: 0, width: 134, height: 134 }
  const compile = (shape) => geometry(el, () => 'auto', bounds, {
    bounds,
    kind: 'rectangle',
    widths: [1, 1, 1, 1],
    corners: Array(4).fill({ x: '50%', y: '50%', shape }),
  })
  const ring = compile('round')
  const serialized = compile('superellipse(1)')
  assert.ok(serialized.box)
  assert.deepEqual(serialized.box, ring.box)
  assert.equal(discretize(serialized).localSegments, discretize(ring).localSegments)
  assert.equal(compile('superellipse(2)').box, undefined)
})
