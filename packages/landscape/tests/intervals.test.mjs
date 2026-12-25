import assert from 'node:assert/strict'
import { test } from 'vitest'
import { gap, neuiLandscape } from '../vite.mjs'
import { exclude, trim } from '../src/intervals.js'
import { of } from 'rxjs'
import create from '../src/plugins/gap.js'
import { intervals } from '../src/material.js'
import { taper } from '../src/profile.js'
import { strokes } from '../src/rays.js'

const segments = [[0, 0, 100, 0, 100, 0]]
const line = { segments, paths: strokes(segments), closed: false, L: 100, geomKey: 'line' }
const samples = (g, at, len = 0) => {
  const values = []
  intervals(g, { at, len, r: 20 }, (j, s, energy) => values.push({ j, s, energy }))
  return values
}

test('gap markers opt in separately and configuration rejects conflicting properties', () => {
  assert.throws(() => gap(''))
  assert.equal(gap().name, 'ls-gap')
  assert.throws(() => neuiLandscape({ plugins: [gap(), gap()] }))
  assert.throws(() => neuiLandscape({ plugins: [gap('lamp-1')] }))
  const g = { ...line, el: { classList: { contains: (m) => m === 'ls-gap' } } }
  const keys = [{ marker: 'ls-gap', at: 'gap-at', len: 'gap-len' }]
  assert.equal(
    modify(g, () => '0%', keys),
    g,
  )
  assert.equal(
    modify(g, () => '100%', []),
    g,
  )
  assert.equal(
    modify(g, (k) => (k === 'gap-at' ? '0%' : '100%'), keys),
    null,
  )
  assert.equal(modify(g, () => '80%', keys).paths[0].end, 80)
})

test('exclusions union on the source axis, including multiple cuts inside one segment', () => {
  const g = exclude(line, [
    [0.7, 0.8],
    [0.4, 0.46],
    [0.1, 0.2],
    [0.45, 0.5],
  ])
  assert.equal(g.L, 100)
  const repeat = exclude({ ...line, width: 7 }, [
    [0.1, 0.2],
    [0.4, 0.5],
    [0.7, 0.8],
  ])
  assert.equal(repeat.segments, g.segments)
  assert.equal(repeat.width, 7)
  assert.deepEqual(
    g.paths.map((p) => [p.start, p.end]),
    [
      [0, 10],
      [20, 40],
      [50, 70],
      [80, 100],
    ],
  )
  assert.equal(
    g.segments.reduce((n, s) => n + s[4], 0),
    70,
  )
  assert.equal(samples(g, 0.15).length, 0)
  assert.equal(samples(g, 0.85)[0].s, 85)
  const lit = samples(g, 0.35, 0.2)
  assert.ok(lit.some((v) => v.s < 40) && lit.some((v) => v.s > 50))
  assert.ok(lit.every((v) => v.s <= 40 || v.s >= 50))
  const total = (a) => a.reduce((n, v) => n + v.energy, 0)
  assert.ok(Math.abs(total(lit) / total(samples(line, 0.35, 0.2)) - 0.5) < 1e-8)
  assert.equal(taper({ ...g, end: 5 }, 40), 0)
  assert.equal(taper({ ...g, end: 5, whole: true }, 40), 1)
  assert.equal(
    exclude(line, [
      [0, 0.5],
      [0.5, 1],
    ]),
    null,
  )
  assert.equal(line.segments[0][4], 100)
})

test('an interval spanning an SVG move introduces no bridge', () => {
  const parts = [
    [0, 0, 50, 0, 50, 0],
    [90, 0, 50, 0, 50, 50],
  ]
  const g = exclude({ ...line, segments: parts, paths: strokes(parts) }, [[0.4, 0.6]])
  assert.deepEqual(
    g.segments.map((s) => s.slice(0, 3)),
    [
      [0, 0, 40],
      [100, 0, 40],
    ],
  )
  assert.equal(samples(g, 0.5).length, 0)
})

test('closed paths retain wrapping lamp time and continuous taper across the original seam', () => {
  const parts = [
    [0, 0, 25, 0, 25, 0],
    [25, 0, 0, 25, 25, 25],
    [25, 25, -25, 0, 25, 50],
    [0, 25, 0, -25, 25, 75],
  ]
  const loop = {
    ...line,
    closed: true,
    segments: parts,
    paths: strokes(parts),
    el: { classList: { contains: () => true } },
  }
  const g = exclude(loop, [[0.04, 0.2]])
  assert.equal(taper({ ...g, end: 10 }, 0), 0.4)
  assert.equal(taper({ ...g, end: 10 }, 100), 0.4)
  assert.ok(samples(g, 0.9, 0.2).some((v) => v.s < 4))
  const wrap = modify(loop, (k) => (k === 'at' ? '90%' : '20%'), [{ marker: 'x', at: 'at', len: 'len' }])
  assert.equal(samples(wrap, 0.95).length, 0)
  assert.equal(samples(wrap, 0.05).length, 0)
  assert.equal(samples(wrap, 0.25).length, 1)
})

function modify(g, read, keys) {
  let result
  const support = {
    ...g,
    markers: keys.filter((k) => g.el.classList.contains(k.marker)).map(() => 'ls-gap'),
    masks: [],
    cuts: [],
    properties: keys.length ? { '--ls-gap-at': read(keys[0].at), '--ls-gap-len': read(keys[0].len) } : {},
  }
  of({ supports: [support] })
    .pipe(create({ name: 'ls-gap', marker: 'ls-gap' }).afterMeasure)
    .subscribe((v) => (result = v.supports[0]))
  return result.masks.length ? trim({ ...g, masks: result.masks, cuts: result.cuts }) : g
}
test('overlapping removals compact the timeline once while masks keep their distance', () => {
  const g = trim({
    ...line,
    cuts: [
      [0.2, 0.4],
      [0.3, 0.5],
    ],
    masks: [[0.6, 0.7]],
  })
  assert.equal(g.L, 70)
  assert.deepEqual(
    g.paths.map((p) => [p.start, p.end]),
    [
      [0, 20],
      [20, 30],
      [40, 70],
    ],
  )
  assert.equal(samples(g, 0.5).length, 0)
})
