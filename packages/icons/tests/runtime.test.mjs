// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'
import { neuiIcons } from '../vite.js'
import { readFileSync } from 'node:fs'
import { expect, test, vi } from 'vitest'
import { compile } from '../registry.js'
import { crossfade, definePreset, defineIcons, defineTransition } from '../index.js'
import { utilities } from '../css.js'
import { paint } from '../frame.js'

const icons = defineIcons({ a: 'M1 1h2v3z', b: { path: 'M2 3a5 6 0 0 1 4 5', strokeWidth: 1 } })
const draw = defineTransition(({ ctx, progress }) => ctx.rotate(progress))
const direct = defineTransition(({ ctx, progress }) => ctx.translate(progress, 0))
const pair = { from: 'a', to: 'b', draw }
const registry = async (pairs) => {
  const { source } = compile({ icons, presets: { default: definePreset({ fallback: crossfade, pairs }) } })
  return import('data:text/javascript,' + encodeURIComponent(source))
}
const context = () => new Proxy({}, { get: (target, key) => (target[key] ??= vi.fn()) })
test('flips time, honors an explicit return and allows opting out', async () => {
  for (const [pairs, method, value] of [
    [[pair], 'rotate', 0.75],
    [[{ ...pair, reversible: false }], 'fill', undefined],
    [[{ from: 'b', to: 'a', draw: direct }, pair], 'translate', 0.25],
  ]) {
    const data = await registry(pairs)
    const ctx = context()
    paint(ctx, 24, 24, data.icons, data.presets, 'b', 'a', 'default', 0.25)
    expect(ctx[method]).toHaveBeenCalled()
    if (value !== undefined) expect(ctx[method].mock.calls[0][0]).toBe(value)
  }
})
test('uses registered geometry at endpoints and expands arcs into curves', async () => {
  const data = await registry([pair])
  const ctx = context()
  paint(ctx, 48, 48, data.icons, data.presets, 'a', 'b', 'missing', 1)
  expect(ctx.bezierCurveTo).toHaveBeenCalled()
  expect(ctx.stroke).toHaveBeenCalled()
  expect(ctx.rotate).not.toHaveBeenCalled()
})
test('validates names, geometry, defaults and pairs', () => {
  for (const options of [
    { icons: { 'transition-none': 'M0 0' } },
    { icons: { x: 'bad' } },
    { icons, presets: {} },
    ...[[pair, pair], [{ ...pair, to: 'unknown' }]].map((pairs) => ({
      icons,
      presets: { default: { fallback: draw, pairs } },
    })),
  ])
    expect(() => compile(options)).toThrow()
})
test('starter classes are available before Vite and grow linearly', () => {
  expect(utilities(compile())).toBe(readFileSync(new URL('../starter.css', import.meta.url), 'utf8'))
  const css = utilities(
    compile({ icons, presets: { default: { fallback: draw }, nav: { fallback: draw, pairs: [pair] } } }),
  )
  expect(css).toContain('@utility icon-preset-nav ')
  expect(css).toContain('@utility icon-transition-nav ')
  expect(css).not.toContain('icon-a-to-b')
})

test('serves scripts before the SPA fallback at a nested base', async () => {
  const root = mkdtempSync(join(tmpdir(), 'icons-dev-'))
  writeFileSync(join(root, 'index.html'), '<html><head></head><body></body></html>')
  const server = await createServer({
    root,
    configFile: false,
    plugins: [neuiIcons()],
    base: '/demo/',
    server: { host: '127.0.0.1', port: 0 },
  })
  try {
    await server.listen()
    const url = server.resolvedUrls.local[0]
    expect(await (await fetch(url)).text()).toContain('/demo/neui-icons/loader.js')
    for (const name of ['loader', 'paint', 'fallback']) {
      const response = await fetch(url + 'neui-icons/' + name + '.js')
      expect(response.headers.get('content-type')).toContain('javascript')
      expect(await response.text()).not.toContain('<html>')
    }
  } finally {
    await server.close()
    rmSync(root, { recursive: true, force: true })
  }
})
