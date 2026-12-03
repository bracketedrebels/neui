import { afterEach, expect, it, vi } from 'vitest'
import { mountLandscape } from '../src/runtime.js'
import { createPreview } from '../src/preview.js'
import { visibleScene } from '../src/visibility.js'
import { neuiLandscape, prepareGlyph } from '../vite.mjs'

const shape = { x: 25, y: 25, w: 20, h: 20, e: 10, rim: false, backed: true, bevel: 1, curve: 0,
  widths: [1,1,1,1], radii: Array(4).fill([2,2]), sources: [] }
const material = { tension: 0.58, maxFaceCurvature: 0.55, glyphs: {} }
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.replaceChildren() })

it('keeps shadow casters outside the viewport in the height field and drops distant figures', () => {
  const view = { left: 0, top: 0, right: 100, bottom: 80 }
  const outside = { ...shape, x: -18 }
  const { left, actors } = visibleScene([outside, { ...shape, x: -2000 }], view, material, 1)
  expect(actors).toHaveLength(1)
  expect(left).toBeLessThan(outside.x)
  expect(actors[0].x + left).toBe(outside.x)
  const emitter = { ...outside, e: 0, x: 150, sources: [{ power: 4 }] }
  expect(visibleScene([emitter], view, material, 0).actors).toHaveLength(1)
})

it('shares a single non-interactive canvas and keeps an unlit document free of rendering work', () => {
  let render
  vi.stubGlobal('requestAnimationFrame', callback => { render = callback; return 1 })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ addEventListener() {} }))
  document.getAnimations = () => []
  const ctx = vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
  const a = mountLandscape(), b = mountLandscape()
  render()
  const overlay = document.querySelector('[data-neui-landscape-layer]')
  expect(document.querySelectorAll('canvas')).toHaveLength(1)
  expect(overlay.querySelector('canvas').hasAttribute('data-neui-landscape-canvas')).toBe(true)
  expect(overlay.style.pointerEvents).toBe('none')
  expect(overlay.hidden).toBe(true)
  expect(ctx).not.toHaveBeenCalled()
  a.dispose(); a.dispose()
  expect(overlay.isConnected).toBe(true)
  b.dispose()
  expect(overlay.isConnected).toBe(false)
})

it('a transparent overlay contributes only where illumination changes', () => {
  const draw = createPreview(material)
  const options = { actors:[shape], w: 80, h: 70, dpr: 1, keyPower: 1, angle: 0, light:false, overlay:true }
  const alpha = draw(options).rgba.filter((_, i) => i % 4 === 3)
  expect(alpha.at(-1)).toBe(0)
  expect(alpha.some(v => v > 0)).toBe(true)
  expect(draw({ ...options, keyPower: 0 }).rgba.every((x,i) => i % 4 !== 3 || x === 0)).toBe(true)
})

it('bakes the material and SVG only in Vite and installs the runtime through the HTML entry', () => {
  const plugin = neuiLandscape({ canvasSelector: '#cloth', glyphs: { delta: 'M 0 0 L 10 0 L 5 10 Z' } })
  expect(plugin.load(plugin.resolveId('virtual:neui-landscape'))).toContain('"delta"')
  expect(plugin.load(plugin.resolveId('virtual:neui-landscape/client'))).toContain('mountLandscape')
  expect(plugin.transformIndexHtml.handler()[0].children).toContain('virtual:neui-landscape/client')
  expect(plugin.load(plugin.resolveId('virtual:neui-landscape'))).toContain('#cloth')
  expect(() => neuiLandscape({ canvasSelector: ' ' })).toThrow()
  expect(() => neuiLandscape({ tension: 2 })).toThrow()
  expect(() => prepareGlyph('M0 0')).toThrow()
})

it('waits for the selected canvas and releases ownership without touching authored markup', async () => {
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ addEventListener() {} }))
  const config = { ...material, canvasSelector: '.cloth' }
  const first = mountLandscape(document, config), other = mountLandscape(document, config)
  const flush = () => new Promise(resolve => queueMicrotask(resolve))
  expect(document.querySelector('canvas')).toBeNull()
  document.body.innerHTML = '<div class="cloth"></div><canvas class="cloth" style="z-index:4"></canvas>'
  await flush()
  document.querySelector('div').remove()
  await flush()
  const original = document.querySelector('canvas'), replacement = original.cloneNode()
  original.replaceWith(replacement)
  await flush()
  first.dispose(); other.refresh(); other.dispose()
  expect(document.body.children).toHaveLength(1)
  expect(document.body.firstChild).toBe(replacement)
  expect(replacement.outerHTML).toBe(original.outerHTML)
})
