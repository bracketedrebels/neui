import assert from 'node:assert/strict'
import { test } from 'vitest'
import { lightGrid } from '../src/sampling.js'

test('the receiver grid covers both ends of a fractional-DPR surface and clipped tiles', () => {
  for (const [cssWidth, cssHeight, dpr] of [[364, 236, 2], [353.2, 235.7, 1.25], [641, 385, 1], [1, 257, 1], [1, 1, 1]]) {
    const width = Math.round(cssWidth * dpr), height = Math.round(cssHeight * dpr)
    const { pitch, tilesX, tilesY, w, h } = lightGrid(width, height, cssWidth, cssHeight, 4096)
    assert.equal(tilesX, Math.ceil((width - 1) / pitch) + 1)
    assert.equal(tilesY, Math.ceil((height - 1) / pitch) + 1)
    assert.ok(w * h >= tilesX * tilesY)
    assert.equal(w & (w - 1), 0)
  }
})

test('the compact texture stays bounded for a large surface or a very narrow strip', () => {
  for (const [width, height] of [[8192, 8192], [4096, 2160], [1, 8192], [8192, 2]]) {
    const { pitch, tilesX, tilesY, w, h } = lightGrid(width, height, width / 2, height / 2, 8192)
    assert.ok(tilesX * tilesY <= w * h)
    assert.ok(w * h <= Math.max(42000 + w, 2 * tilesX * tilesY))
    assert.ok(w >= tilesX && h >= tilesY)
    assert.ok(pitch >= 2 && w <= 8192 && h <= 8192)
  }
})

test('fragment output lanes are addressable by desktop WebGL compilers', async () => {
  const sources = { ...await import('../src/sampling.js'), ...await import('../src/shaders.js') }
  for (const [name, source] of Object.entries(sources)) {
    if (typeof source !== 'string' || name.endsWith('Vertex')) continue
    for (const [, output] of source.matchAll(/(?:^|;)\s*(?:layout\([^)]*\)\s*)?out\s+\w+\s+(\w+)\s*;/gm)) {
      const indices = new RegExp('\\b' + output + '\\s*\\[([^\\]]+)\\]', 'g')
      for (const [, index] of source.matchAll(indices))
        assert.match(index.trim(), /^\d+u?$/, name + ' indexes fragment output ' + output + ' with ' + index)
    }
  }
})
