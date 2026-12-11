import assert from 'node:assert/strict'
import { test } from 'vitest'
import { createPreview } from '../src/preview.js'
import { makeTerrain } from '../src/preview-terrain.js'

const material = { glyphs: {}, tension: 0.58, maxFaceCurvature: 0.55 }
const settings = { w: 240, h: 120, dpr: 1, angle: 270, backdrop: 0x484f55, keyPower: 1 }
const ridge = {
  x: 110, y: 60, w: 8, h: 100, rim: false, backed: true, bevel: 0, curve: 0, e: 16,
  cornerExponent: 4, widths: [1,1,1,1], radii: Array(4).fill([0,0]), sources: [],
}
const point = { at: .25, length: 0, power: 20, width: 8, color: [1,1,1] }
const lamp = { ...ridge, x: 50, w: 4, h: 4, e: 20, sources: [point] }
const sample = (image, x, y = 60) => image[(y * settings.w + x) * 4]

test('cast and receive flags act independently for both studio and local lights', () => {
  const render = createPreview(material)
  const frame = (actors, keyPower = 1) => render({ ...settings, actors, keyPower }).rgba
  const flat = frame([]), both = frame([ridge]), unshadowed = frame([{ ...ridge, castShadow: false }])
  const unlit = frame([{ ...ridge, receiveLight: false }])
  assert.equal(sample(unlit, 100), sample(flat, 100))
  assert.equal(sample(unlit, 165), sample(both, 165))
  assert.ok(sample(unshadowed, 165) > sample(both, 165))
  assert.equal(sample(unshadowed, 100), sample(both, 100))
  const off = frame([{ ...ridge, castShadow: false, receiveLight: false }])
  assert.ok(off.every((channel, i) => Math.abs(channel - flat[i]) <= 1))
  const local = frame([ridge, lamp], 0)
  assert.ok(sample(frame([{ ...ridge, castShadow: false }, lamp], 0), 155) > sample(local, 155) + 60)
  assert.ok(sample(local, 100) > 160)
  assert.equal(sample(frame([{ ...ridge, receiveLight: false }, lamp], 0), 100), 0)
  assert.ok(sample(frame([{ ...lamp, receiveLight: false }], 0), 52) > 200)
  assert.deepEqual(frame([{ ...ridge, castShadow: true, receiveLight: true }]), both)
})

test('height for mounting and normals stays complete; rays see covered lower casters and an open cut', () => {
  const terrain = actors => makeTerrain(actors, material, 240, 120, 240, 120)
  const i = 60 * 240 + 110
  const under = { ...ridge, e: 7 }, over = { ...ridge, castShadow: false }
  const f = terrain([under,over])
  assert.equal(f.z[i], 16)
  assert.equal(f.shadowZ[i], 7)
  const cut = terrain([{ ...ridge, e: -5, castShadow: false }])
  assert.equal(cut.z[i], -5)
  assert.ok(cut.shadowZ[i] <= cut.z[i])
  assert.equal(cut.shadowZ[0], 0)
  const masked = terrain([ridge, { ...ridge, e: -2, receiveLight: false }])
  assert.equal(masked.noReceive[i], 1)
  assert.equal(masked.noReceive[0], 0)
})
