import assert from 'node:assert/strict'
import { test } from 'vitest'
import { createPreview } from '../src/preview.js'
import { makeTerrain } from '../src/preview-terrain.js'

const material = { glyphs: {}, tension: 0.58, maxFaceCurvature: 0.55 }
const w = 115, h = 88
const point = { at: 0, length: 0, width: 9, power: 2, color: [1, 0, 0] }
const ring = {
  x: 58, y: 44, w: 62, h: 62, radii: Array(4).fill([31, 31]), widths: [9, 9, 9, 9],
  quartic: false, rim: true, e: 7, backed: false, bevel: 2, curve: 0,
  sources: [point, { ...point, at: 0.25, color: [0, 1, 0] }],
}
const settings = { actors: [ring], angle: 315, keyPower: 1, backdrop: 0x484f55, dpr: 1, w, h }
const rgbRange = (frame) => {
  let lo = 255, hi = 0
  for (let k = 0; k < frame.length; k += 4) {
    lo = Math.min(lo, frame[k])
    hi = Math.max(hi, frame[k])
  }
  return hi - lo
}
test('a raised rim supports both lips while its suspended inner span slopes toward a level center', () => {
  const radius = 112, border = 46, center = 150
  const raised = {
    ...ring, x: center + 0.5, y: center + 0.5, w: 2 * radius, h: 2 * radius, e: 16,
    radii: Array(4).fill([radius, radius]), widths: Array(4).fill(border), curve: -0.37, bevel: 0,
  }
  const size = 2 * center + 1
  const profile = (actor, tension = material.tension) => {
    const field = makeTerrain([actor], { ...material, tension }, size, size, size, size)
    return (offset) => field.z[center * size + center + offset]
  }
  const z = profile(raised)
  const inside = radius - border
  assert.equal(z(inside), raised.e)
  assert.equal(z(radius), raised.e)
  assert.ok(z(0) > 0 && z(0) < z(inside / 2) && z(inside / 2) < z(inside - 1))
  assert.ok(Math.abs(z(1) - z(0)) < 0.01)
  assert.equal(z(-inside / 2), z(inside / 2))
  assert.ok(z(radius + 1) < z(radius))
  assert.ok(profile(raised, 1)(0) > z(0))
  assert.ok(profile({ ...raised, widths: Array(4).fill(106) })(0) > z(0))
  assert.equal(profile({ ...raised, bevel: 3 })(inside), raised.e - 3)
  assert.equal(profile({ ...raised, backed: true })(0), 0)
  assert.equal(profile({ ...raised, e: -16 })(0), -16)
})

test('without WebGL, a one-pixel move recalculates the lit surface and reset restores every pixel', () => {
  const draw = createPreview(material)
  const base = draw(settings).rgba
  const moved = draw({ ...settings, actors: [{ ...ring, x: ring.x + 1 }] }).rgba
  assert.ok(rgbRange(base) > 60)
  assert.ok(rgbRange(moved) > 60)
  assert.notDeepEqual(base, moved)
  assert.deepEqual(draw(settings).rgba, base)
  const diffuse = { ...ring, sources: [] }
  const key = draw({ ...settings, actors: [diffuse] }).rgba
  assert.ok(rgbRange(key) > 25)
  assert.notDeepEqual(key, draw({ ...settings, actors: [diffuse], angle: 135 }).rgba)
  assert.notDeepEqual(key, draw({ ...settings, actors: [{ ...diffuse, e: -7, backed: true }] }).rgba)
})
test('moving only the second source preserves the first colour channel and zero power extinguishes the scene', () => {
  const draw = createPreview(material)
  const lightOnly = { ...settings, keyPower: 0 }
  const before = draw(lightOnly).rgba
  const changed = { ...ring, sources: [point, { ...ring.sources[1], at: 0.7, length: 0.13 }] }
  const after = draw({ ...lightOnly, actors: [changed] }).rgba
  let greenChanged = 0
  for (let k = 0; k < before.length; k += 4) {
    assert.equal(before[k], after[k])
    greenChanged += before[k + 1] !== after[k + 1]
  }
  assert.ok(greenChanged > 20)
  const off = draw({ ...lightOnly, actors: [{ ...ring, sources: [] }] }).rgba
  assert.ok(off.every((value, i) => value === (i % 4 === 3 ? 255 : 0)))
})

test('a recessed two-pixel filament brightens at fixed width and responds to live width overrides', () => {
  const draw = createPreview(material)
  const groove = { ...ring, x: 50, y: 35, w: 66, h: 32, e: -1, bevel: 1, backed: true,
    widths: [2, 2, 2, 2], radii: Array(4).fill([0, 0]), receiveLight: false }
  function section(power, width = 2) {
    const lamp = { ...point, length: 1, power, width }
    const frame = draw({ ...settings, w: 100, h: 70, keyPower: 0, actors: [{ ...groove, sources: [lamp] }] })
    return Array.from({ length: 15 }, (_, i) => frame.rgba[4 * ((13 + i) * frame.width + 50)])
  }
  const dim = section(0.55), bright = section(5)
  const corePixels = pixels => pixels.filter(value => value > 200).length
  assert.ok(Math.max(...bright) > Math.max(...dim))
  assert.equal(corePixels(dim), 2)
  assert.equal(corePixels(bright), 2)
  assert.equal(corePixels(section(5, 6)), 6)
  assert.deepEqual(section(5, 0), Array(15).fill(0))
  assert.deepEqual(section(5), bright)
})

test('a one-pixel groove retains its filament and directional shadow through quarter-pixel translations', () => {
  const draw = createPreview(material)
  const groove = {
    ...ring, x: 60, y: 44, w: 72, h: 44, radii: Array(4).fill([0, 0]),
    widths: [1, 1, 1, 1], e: -5, backed: true, bevel: 3,
  }
  const lamp = { ...point, length: 1, power: 4.5, width: 4 }
  const linear = (byte) => {
    const value = byte / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  function section(offset, keyPower, sources) {
    const { width, rgba } = draw({
      ...settings, actors: [{ ...groove, y: groove.y + offset, sources }], angle: 330, keyPower,
    })
    let energy = 0
    const ground = linear(rgba[0])
    for (let y = 16; y < 29; y++) energy += linear(rgba[4 * (y * width + 59)]) - ground
    return energy
  }
  const offsets = [0, 0.25, 0.5, 0.75]
  const core = offsets.map((offset) => section(offset, 0, [lamp]))
  const shadow = offsets.map((offset) => section(offset, 1, []))
  assert.ok(Math.min(...core) > 0.9 && Math.max(...core) - Math.min(...core) < 0.12)
  assert.ok(Math.max(...shadow) < -0.05 && Math.max(...shadow) - Math.min(...shadow) < 0.012)
})

test('changing the backdrop reproduces its colour under unit light and preserves relief', () => {
  const draw = createPreview(material)
  const graphite = draw(settings).rgba
  const pearl = draw({ ...settings, backdrop: 0xedb591 }).rgba
  const flat = draw({ ...settings, backdrop: 0xedb591, actors: [] }).rgba
  assert.deepEqual([...flat.slice(0, 3)], [237, 181, 145])
  assert.ok(pearl[0] > graphite[0] + 85)
  assert.ok(rgbRange(pearl) > 40)
  assert.deepEqual(draw(settings).rgba, graphite)
  const off = draw({ ...settings, backdrop: 0xedb591, keyPower: 0, actors: [{ ...ring, sources: [] }] }).rgba
  assert.ok(off.every((value, i) => value === (i % 4 === 3 ? 255 : 0)))
})
