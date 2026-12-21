import { test } from 'vitest'
import assert from 'node:assert/strict'
import { extract } from '../vite.mjs'
import { zones, solve } from '../src/kernel.js'
import { readFileSync } from 'node:fs'
const css = readFileSync('apps/surface-lab/style.css', 'utf8')
test('one Tailwind block with or without prefix', () => {
  const cfg = extract(css)
  assert.equal(cfg.marker, 'tw:ls')
  assert.equal(extract(css.replace(' prefix(tw)', '')).marker, 'ls')
  assert.equal(cfg.fixed['sun-angle'], undefined)
  const locked = css.replace('elevation:', 'sun-angle: 315deg; elevation:')
  assert.equal(extract(locked).fixed['sun-angle'], '315deg')
  assert.deepEqual(cfg.scales.elevation, ['-4', '0', '3', '8'])
  assert.throws(() => extract(locked.replace('315deg', 'bad')))
})
const line = (x, z = 3, width = 6) => ({ segments: [[x, 90, 0, 30, 30, 0]], z, width })
const peak = (arr) => Math.max(...solve({ x: 0, y: 0, w: 60, h: 60, sag: 10, items: arr }).H)
test('third support participates and order is irrelevant', () => {
  const arr = [line(24), line(36), line(48, 8)]
  assert.equal(peak(arr), 8)
  assert.equal(peak(arr.reverse()), 8)
})
test('wide contact extends beyond the old raster cutoff', () => {
  assert.equal(solve({ x: 0, y: 0, w: 100, h: 80, items: [line(0, 3, 240)], sag: 10 }).H[32 * 100 + 38], 3)
})
test('merge, separate, fallback and negative-only scene', () => {
  assert.equal(zones([line(50), line(350)], 10, 400, 200).length, 2)
  assert.equal(zones([line(50), line(100)], 10, 400, 200).length, 1)
  assert.equal(zones([line(50), line(350)], 0, 400, 200).length, 1)
  assert.equal(zones([line(50, -1)], 10, 400, 200).length, 0)
})
test('compare split heights against full reference', () => {
  const items = [line(80), line(350), line(600)],
    W = 700,
    H = 250
  const full = solve(zones(items, 10, W, H, true)[0])
  const copy = new Float32Array(full.H.length)
  for (const box of zones(items, 10, W, H)) {
    const a = solve(box)
    assert.ok(!a.leak)
    for (let row = 0; row < a.h; row++)
      copy.set(a.H.subarray(row * a.w, (row + 1) * a.w), (row + a.y - full.y) * full.w + a.x - full.x)
  }
  assert.ok(copy.every((x, i) => Math.abs(full.H[i] - x) < 0.001))
})
import { sources, heights } from '../src/material.js'
import { policy } from '../src/policy.mjs'
test('bevel, edge and lamp offsets are independent build settings', () => {
  const { fixed } = policy({ bevel: '1.5px', edge: '85%', 'lamp-2-offset': '-2px', 'lamp-2-color': '#65e7da' })
  assert.equal(fixed.bevel, '1.5px')
  assert.equal(fixed['lamp-2-offset'], '-2px')
})
test('point at 100% stays at the end of open paths and wraps on a loop', () => {
  const lamp = { at: 1, len: 0, power: 1, r: 30, offset: 2, color: [1, 0, 0], soft: 0.3, in: 1, out: 0.25 }
  const item = { L: 30, width: 6, z: 3, lamps: [lamp], segments: [[0, 0, 30, 0, 30, 0]] }
  const map = heights([], 50, 60)
  assert.deepEqual([...sources([item], map).slice(0, 2)], [30, 2])
  assert.deepEqual([...sources([{ ...item, closed: true }], map).slice(0, 2)], [0, 2])
  const pair = sources([{ ...item, lamps: [lamp, { ...lamp, offset: -2 }] }], map)
  assert.equal(pair.length, 32)
  assert.equal(pair[17], -2)
})
import { taper } from '../src/profile.js'
test('symmetric taper, overlapping ends, closure and build policy', () => {
  const g = { L: 100, end: 40, shape: 0 }
  for (const shape of [-3, -1, 0, 1, 3]) {
    const a = { ...g, shape }
    assert.equal(taper(a, 0), 0)
    assert.equal(taper(a, 100), 0)
    assert.equal(taper(a, 50), 1)
    assert.equal(taper(a, 20), taper(a, 80))
    assert.equal(Math.sign(taper(a, 20) - 0.5), Math.sign(shape))
  }
  assert.equal(taper({ ...g, end: 100 }, 50), 0.5)
  assert.equal(taper({ ...g, end: 0 }, 0), 1)
  assert.equal(taper({ ...g, closed: true }, 0), 1)
  assert.equal(policy({ end: '20px', shape: '-1' }).fixed.end, '20px')
})
test('point lamp follows the signed height and fades with the relief', () => {
  for (const z of [3, -4]) {
    const item = {
      L: 100,
      end: 40,
      shape: 0,
      width: 6,
      z,
      segments: [[0, 0, 100, 0, 100, 0]],
      lamps: [{ at: 0.2, len: 0, w: 1, power: 1, r: 30, offset: 0, color: [1, 0, 0], soft: 0.3, in: 1, out: 0.25 }],
    }
    const a = sources([item], heights([], 110, 30))
    assert.equal(a[2], z / 2)
    assert.ok(Math.abs(a[11] - 0.22) < 1e-6)
  }
})
test('solver follows local arc length along the support', () => {
  const g = { segments: [[30, 60, 120, 0, 120, 0]], width: 9, L: 120, end: 60, z: 3, shape: 0 }
  const { H } = solve({ x: 0, y: 0, w: 60, h: 40, sag: 10, items: [g] })
  assert.equal(H[20 * 60 + 30], 3)
  assert.ok(Math.abs(H[20 * 60 + 20] - 1.5) < 0.05)
  assert.equal(H[20 * 60 + 20], H[20 * 60 + 40])
})
import { strokes, breaks } from '../src/rays.js'
import { rasterTaper } from '../src/profile.js'
test('stroke vs path profiles, coincident arc coordinates at a move', () => {
  const segments = [
    [0, 0, 20, 0, 20, 0],
    [40, 0, 20, 0, 20, 20],
    [60, 0, 0, 20, 20, 40],
    [60, 20, -20, 0, 20, 60],
    [40, 20, 0, -20, 20, 80],
  ]
  const paths = strokes(segments),
    g = { paths, L: 100, end: 8 }
  assert.equal(paths.length, 2)
  assert.equal(rasterTaper(g, 20), 0)
  assert.equal(rasterTaper(g, 21), 1)
  assert.equal(taper({ ...g, whole: true }, 20), 1)
  assert.equal(taper(g, 16), 0.5)
  assert.equal(taper(g, 100), 1)
  assert.equal(policy({ 'end-scope': 'stroke' }).fixed['end-scope'], 'stroke')
  assert.throws(() => policy({ 'end-scope': 'move' }))
})
test('continuous moves, reversed joins and T junctions do not create tips', () => {
  const paths = strokes([
    [0, 0, 20, 0, 20, 0],
    [20, 0, 20, 0, 20, 20],
    [60, 0, -20, 0, 20, 40],
    [12, 20, 0, -20, 20, 60],
  ])
  assert.deepEqual(
    paths.map((p) => [p.left, p.right]),
    [
      [true, false],
      [true, false],
      [true, false],
    ],
  )
})
test('no corner rays, no escape through an unlit opening', () => {
  const segments = [
    [0, 0, 20, 0, 20, 0],
    [20, 0, -18, 8, Math.hypot(18, 8), 20],
    [80, 40, 20, 0, 20, 20 + Math.hypot(18, 8)],
  ]
  const lamp = { at: 0, len: 0.25, power: 1, r: 70, offset: 0, color: [1, 0, 0], soft: 0.3, in: 1, out: 1 }
  const g = { segments, paths: strokes(segments), L: 40 + Math.hypot(18, 8), end: 4, width: 5, z: -4, lamps: [lamp] }
  const data = sources([g], heights([], 120, 60), true)
  assert.ok(data[13] < 0)
  for (let i = 0; i < data.length; i += 16) {
    assert.ok(data[i] < 20)
    if (data[i] > 6) assert.equal(Math.abs(data[i + 13]), 0)
  }
  assert.deepEqual(breaks(segments), [segments[2][5]])
})

test('lift accepts CSS pixels and existing unitless presets', () => {
  assert.deepEqual(policy({ lift: ['3', '12px'] }).scales.lift, ['3', '12px'])
  assert.equal(policy({ lift: '10px' }).fixed.lift, '10px')
  assert.throws(() => policy({ lift: '10%' }))
})

const grooveLamp = { at: 0, len: 1, power: 1, r: 60, offset: -3, color: [1, 0, 0], soft: 0.3, in: 0, out: 1 }
const flatLine = [[0, 0, 60, 0, 60, 0]]
const groove = { segments: flatLine, paths: strokes(flatLine), L: 60, width: 8, z: -4, end: 4, lamps: [grooveLamp] }
const field = heights([], 80, 60)

test('projection preserves the fixed lamp grid, power, offset and side flows without adding emitters', () => {
  const direct = sources([groove], field)
  const projected = sources([groove], field, true)
  assert.equal(projected.length, 20 * 16)
  for (let i = 0; i < projected.length; i += 16) {
    assert.equal(projected[i], (i / 16) * 3 + 1.5)
    assert.equal(projected[i + 1], -3)
    assert.ok(Math.abs(projected[i + 13]) <= 1)
    projected[i + 13] = direct[i + 13]
  }
  assert.deepEqual(projected, direct)
})
test('point lamp projects uphill according to the slope beneath it, including partial intervals', () => {
  function response(x, settings = {}) {
    const lamp = { ...grooveLamp, at: x / 60, len: 0 }
    const data = sources([{ ...groove, ...settings, lamps: [lamp] }], field, true)
    assert.equal(data.length, 16)
    assert.equal(data[0], x)
    return data[13]
  }
  assert.equal(response(2), -1)
  assert.equal(response(58), 1)
  assert.equal(Math.abs(response(30)), 0)
  assert.equal(response(2, { end: 0 }), 0)
  assert.equal(response(2, { z: 4 }), 0)
  assert.ok(Math.abs(response(2, { end: 20 })) < 0.5)
  assert.notEqual(response(2, { shape: -1 }), response(2))
})
test('a move never contributes a false slope between disconnected strokes', () => {
  const segments = [
    [0, 0, 30, 0, 30, 0],
    [40, 0, 0, 30, 30, 30],
  ]
  const item = { ...groove, segments, paths: strokes(segments) }
  for (const whole of [true, false]) {
    const data = sources([{ ...item, whole }], field, true)
    assert.equal(data.length, 20 * 16)
    assert.deepEqual([...data.slice(9 * 16, 9 * 16 + 2)], [28.5, -3])
    assert.deepEqual([...data.slice(10 * 16, 10 * 16 + 2)], [43, 1.5])
    assert.equal(data[9 * 16 + 13] > 0, !whole)
    assert.equal(data[10 * 16 + 13] < 0, !whole)
  }
})
