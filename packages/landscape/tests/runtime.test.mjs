import { afterEach, expect, it, vi } from 'vitest'
import { mountLandscape } from '../src/runtime.js'
import * as renderer from '../src/renderer.js'
import { readActor, readBackdrop, sourceRadius } from '../src/scene.js'
import { createPreview } from '../src/preview.js'
import { visibleScene } from '../src/visibility.js'
import { neuiLandscape, prepareGlyph } from '../vite.mjs'

const shape = { x: 25, y: 25, w: 20, h: 20, e: 10, rim: false, backed: true, bevel: 1, curve: 0,
  widths: [1,1,1,1], radii: Array(4).fill([2,2]), sources: [] }
const material = { tension: 0.58, maxFaceCurvature: 0.55, glyphs: {} }
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.replaceChildren() })

it('resolves both source diameters independently of contour width and DOM borders', () => {
  const node = document.createElement('div')
  document.body.append(node)
  node.style.cssText = 'border-style:solid;border-width:2px 6px 4px 3px'
  const diameters = () => {
    const actor = readActor(node, { left: 0, top: 0 }, material)
    return actor.sources.map(source => 2 * sourceRadius(source))
  }
  expect(diameters()).toEqual([1, 1])
  node.style.setProperty('--neui-contour-width', '5px')
  node.style.setProperty('--neui-light-width-2', '1.25px')
  expect(diameters()).toEqual([1, 1.25])
  node.style.setProperty('--neui-light-width', '9px')
  node.style.setProperty('--neui-light-width-2', '0px')
  expect(diameters()).toEqual([9, 0])
  node.style.removeProperty('--neui-light-width')
  node.style.removeProperty('--neui-light-width-2')
  node.style.setProperty('--neui-contour-width', 'auto')
  node.style.borderWidth = '3px'
  expect(diameters()).toEqual([1, 1])
})

it('composites ancestor background colours and only reads the page colour underneath transparency', () => {
  document.body.innerHTML = '<div style="background-color:rgb(24,60,100)"><canvas></canvas></div>'
  const canvas = document.querySelector('canvas'), pageColor = vi.fn(() => 'rgb(0,0,0)')
  canvas.style.backgroundColor = 'rgba(224, 100, 20, 0.5)'
  expect(readBackdrop(canvas, pageColor)).toBe(0x7c503c)
  expect(pageColor).not.toHaveBeenCalled()
  canvas.parentElement.style.backgroundColor = 'transparent'
  expect(readBackdrop(canvas, pageColor)).toBe(0x70320a)
  expect(pageColor).toHaveBeenCalledOnce()
})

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
  const options = { actors:[shape], w: 80, h: 70, dpr: 1, keyPower: 1, angle: 0, backdrop:0x394147, overlay:true }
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

it.each(['authored', 'injected'])('reuses a stationary ring while its %s stage scrolls', (kind) => {
  let render
  vi.stubGlobal('requestAnimationFrame', callback => { render = callback; return 1 })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ addEventListener() {} }))
  document.getAnimations = () => []
  const draw = vi.fn(), dispose = vi.fn()
  vi.spyOn(renderer, 'createSurfaceRenderer').mockReturnValue({ draw, dispose })
  document.body.innerHTML = `<section data-neui-landscape-stage>
    <div class="neui-landscape" style="--neui-elevation:8px;--neui-light-length:100%;--neui-light-strength:4"></div>
    ${kind === 'authored' ? '<canvas id="ring"></canvas>' : ''}
  </section>`
  const stage = document.querySelector('section'), actor = stage.querySelector('div')
  const target = stage.querySelector('canvas') ?? stage
  let top = 120, dx = 0, noise = 0
  vi.spyOn(target, 'getBoundingClientRect').mockImplementation(() => new DOMRect(10, top, 300, 180 + noise))
  vi.spyOn(actor, 'getBoundingClientRect').mockImplementation(() => new DOMRect(100 + dx, top + 60 + noise, 72, 72 - noise))
  const config = kind === 'authored' ? { ...material, canvasSelector: '#ring' } : material
  const scene = mountLandscape(document, config)
  const scroll = y => {
    top = y
    noise = noise ? 0 : 0.00002
    document.dispatchEvent(new Event('scroll'))
    render()
  }
  try {
    render()
    const first = draw.mock.calls[0][0][0]
    expect(first.sources[0].length).toBe(1)
    for (const y of [84.125, -15.75, -97.33, -240.5, 120.375]) scroll(y)
    expect(draw).toHaveBeenCalledTimes(1)
    expect(dispose).not.toHaveBeenCalled()
    // An actor scrolling independently still changes its location inside the bitmap.
    dx = 0.25
    scroll(120.375)
    expect(draw).toHaveBeenCalledTimes(2)
    const offset = kind === 'authored' ? -draw.mock.lastCall[3].crop.x
      : parseFloat(stage.querySelector('canvas').style.left)
    expect(draw.mock.lastCall[0][0].x + offset).toBe(first.x + dx)
    scroll(-240)
    actor.style.setProperty('--neui-light-length', '25%')
    scene.refresh()
    render()
    expect(draw).toHaveBeenCalledTimes(2)
    scroll(100)
    expect(draw).toHaveBeenCalledTimes(3)
    expect(draw.mock.lastCall[0][0].sources[0].length).toBe(0.25)
  } finally {
    scene.dispose()
  }
})
