import { expect, test } from 'vitest'
import { fieldSize, prepareGlyph } from '../vite.mjs'
import { glyphDistance, lightPaths, unpackMaterial } from '../src/scene.js'
import { makeTerrain } from '../src/preview-terrain.js'

const chevron = prepareGlyph('M0 0 L12 8 L0 16 L3 8 Z')
const config = { tension: 0.58, maxFaceCurvature: 0.55, fieldSize, glyphs: { chevron } }
const material = unpackMaterial(config)
const actor = {
  x: 100.5,
  y: 100.5,
  w: 108,
  h: 108,
  e: 13,
  curve: 0,
  bevel: 0,
  rim: false,
  backed: false,
  widths: [0, 0, 0, 0],
  radii: Array(4).fill([0, 0]),
  glyph: material.glyphs.chevron,
  sources: [],
}

test('a suspended chevron has a smooth slope through the notch and across the distance texture boundary', () => {
  const size = 201,
    field = makeTerrain([actor], material, size, size, size, size)
  const z = (x, y) => field.z[(100 + y) * size + 100 + x]
  expect(z(0, 0)).toBe(actor.e)
  expect(z(-27, 0)).toBeGreaterThan(0)
  expect(z(-27, 0)).toBeLessThan(actor.e)
  // The symmetry axis used to flip between the normals of two equidistant edges.
  expect(Math.abs(z(-27, -1) + z(-27, 1) - 2 * z(-27, 0))).toBeLessThan(0.06)
  // The old atlas ended at y=-54; continuing its distance added a crease here.
  expect(z(-49, -54)).toBeGreaterThan(1)
  expect(Math.abs(z(-49, -55) + z(-49, -53) - 2 * z(-49, -54))).toBeLessThan(0.06)
  expect(z(-90, -90)).toBe(0)
  const path = lightPaths(actor, material)[0].path
  for (const { a, b } of path.edges)
    expect(Math.abs(glyphDistance(actor.glyph, (a[0] + b[0]) / actor.w, (a[1] + b[1]) / actor.h))).toBeLessThan(0.006)
  expect(lightPaths({ ...actor, w: 216, h: 216 }, material)[0].path.length).toBeCloseTo(2 * path.length)
})

test('baked drape fields decode like older configurations and keep compound contact openings', () => {
  const ring = prepareGlyph('M0 0 L20 0 L20 20 L0 20 Z M6 6 L6 14 L14 14 L14 6 Z')
  const { drape, ...previous } = chevron
  const glyphs = unpackMaterial({ ...config, glyphs: { previous, ring } }).glyphs
  expect(drape).toBeTruthy()
  expect(glyphs.previous.drapeGrid.length).toBe(fieldSize ** 2)
  for (const i of [0, 36, 322, 8290, 15200])
    expect(glyphs.previous.drapeGrid[i]).toBeCloseTo(actor.glyph.drapeGrid[i], 3)
  expect(
    new Set([
      glyphs.previous.layer,
      glyphs.previous.drapeLayer,
      glyphs.ring.layer,
      glyphs.ring.spanLayer,
      glyphs.ring.drapeLayer,
    ]).size,
  ).toBe(5)
  expect(glyphDistance(glyphs.ring, 0, 0)).toBeGreaterThan(0)
})
