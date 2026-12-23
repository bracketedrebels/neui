// @vitest-environment node
import { svg } from '../svg.js'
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

test('file and inline masks share the same centered multi-part geometry', async () => {
  const root = mkdtempSync(join(tmpdir(), 'icon-file-'))
  try {
    const xml =
      '<svg viewBox="1 2 20 10"><g transform="translate(2 3)" fill-rule="evenodd"><rect width="8" height="6"/><circle cx="6" cy="4" r="2" fill="none" stroke="black"/></g></svg>'
    writeFileSync(join(root, 'test.svg'), xml)
    const result = compile({ icons: { local: svg('./test.svg'), inline: svg(xml) } }, root)
    expect(result.files).toEqual([join(root, 'test.svg')])
    expect(result.masks.local).toBe(result.masks.inline)
    const { icons, presets } = await import('data:text/javascript,' + encodeURIComponent(result.source))
    const ctx = context()
    paint(ctx, 24, 24, icons, presets, 'local', 'inline', 'default', 0)
    expect(ctx.transform).toHaveBeenNthCalledWith(1, 1, 0, 0, 1, -1, 3)
    expect(ctx.transform).toHaveBeenNthCalledWith(2, 1, 0, 0, 1, 2, 3)
    expect(ctx.fill).toHaveBeenCalledWith('evenodd')
    expect(ctx.stroke).toHaveBeenCalledOnce()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('unsupported graphics fail with the icon name', () => {
  for (const body of ['<script/>', '<use href="#external"/>', '<path style="fill:red"/>']) {
    expect(() => compile({ icons: { logo: svg('<svg viewBox="0 0 24 24">' + body + '</svg>') } })).toThrow(
      /logo: Unsupported/,
    )
  }
})

test('only reachable pairs and presets survive selection', () => {
  const { sourceFor } = compile({
    icons,
    presets: { default: { fallback: crossfade, pairs: [pair] }, spare: { fallback: direct } },
  })
  const usage = { icons: new Set(['a']), presets: new Set() }
  expect(sourceFor(usage)).not.toMatch(/rotate|spare|translate/)
  usage.icons.add('b')
  expect(sourceFor(usage)).toContain('b:a')
  usage.presets.add('spare')
  expect(sourceFor(usage)).toContain('translate')
})
