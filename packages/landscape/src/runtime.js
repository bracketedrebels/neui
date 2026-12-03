import { createSurfaceRenderer } from './renderer.js'
import { createPreviewCanvas } from './preview-canvas.js'
import { readActor, unpackMaterial } from './scene.js'
import { visibleScene } from './visibility.js'
import { installations } from './registry.js'

const selector = '.neui-landscape,[data-neui-landscape]'
const defaults = { tension: 0.58, maxFaceCurvature: 0.55, fieldSize: 129, glyphs: {} }

export function mountLandscape(doc = document, config = defaults) {
  let entry = installations.get(doc)
  if (!entry) {
    entry = install(doc, config)
    installations.set(doc, entry)
  }
  entry.owners++
  let released = false
  return { refresh: entry.refresh, dispose() {
    if (released) return
    released = true
    if (--entry.owners === 0) { entry.stop(); installations.delete(doc) }
  } }
}

function install(doc, config) {
  const win = doc.defaultView
  const root = doc.documentElement
  const stage = doc.querySelector('[data-neui-landscape-stage]')
  const host = stage || doc.body
  const overlay = !stage?.hasAttribute('data-neui-landscape-solid')
  const material = unpackMaterial(config)
  const layer = doc.createElement('div')
  layer.setAttribute('data-neui-landscape-layer', '')
  layer.setAttribute('aria-hidden', 'true')
  layer.style.cssText = 'pointer-events:none;overflow:hidden;position:' + (stage ? 'absolute' : 'fixed') +
    ';inset:0;z-index:var(--neui-landscape-z,2147483646)'
  function makeCanvas() {
    const c = doc.createElement('canvas')
    c.setAttribute('aria-hidden', 'true')
    c.style.cssText = 'pointer-events:none;position:absolute;display:block'
    return c
  }
  let canvas = makeCanvas()
  layer.append(canvas)
  host.prepend(layer)
  const elements = new Set()
  const controller = new AbortController()
  const listeners = { signal: controller.signal }
  let gl, cpu, frame = 0, last = '', stopped = false, paused = false, mode = 'idle'
  function status(value, error) {
    mode = value
    doc.dispatchEvent(new CustomEvent('neui-landscape-status', { detail: { mode, reason: error?.message || '' } }))
  }
  function cpuFallback(error) {
    gl?.dispose()
    gl = undefined
    const replacement = makeCanvas()
    replacement.style.cssText = canvas.style.cssText
    canvas.replaceWith(replacement)
    canvas = replacement
    cpu = createPreviewCanvas(canvas, material, () => {}, e => status('error', e), overlay)
    status('cpu', error)
  }
  function open() {
    const target = canvas
    target.addEventListener('webglcontextlost', e => {
      e.preventDefault()
      if (stopped || canvas !== target) return
      cpuFallback(Error('Контекст WebGL потерян'))
      last = ''
      refresh()
    }, listeners)
    target.addEventListener('webglcontextrestored', () => {
      if (stopped) return
      cpu?.dispose()
      cpu = undefined
      canvas.replaceWith(target)
      canvas = target
      last = ''
      refresh()
    }, { ...listeners, once: true })
    try { gl = createSurfaceRenderer(target, material, overlay); status('webgl2') }
    catch (e) { cpuFallback(e) }
  }
  function render() {
    frame = 0
    if (paused || stopped || doc.hidden) return
    const box = stage?.getBoundingClientRect() ?? { left: 0, top: 0, right: win.innerWidth, bottom: win.innerHeight }
    const view = { left: Math.max(0, box.left), top: Math.max(0, box.top),
      right: Math.min(win.innerWidth, box.right), bottom: Math.min(win.innerHeight, box.bottom) }
    const css = win.getComputedStyle(stage || root)
    const power = parseFloat(css.getPropertyValue('--neui-global-light-power'))
    const angle = parseFloat(css.getPropertyValue('--neui-global-light-angle'))
    const settings = { angle: Number.isFinite(angle) ? angle : 315, keyPower: Number.isFinite(power) ? Math.max(0, power) : 1,
      light: css.getPropertyValue('--neui-cloth-theme').trim() === 'light',
      smooth: css.getPropertyValue('--neui-smooth-joints').trim() === 'on', dpr: win.devicePixelRatio || 1 }
    const all = []
    for (const node of elements) {
      if (win.getComputedStyle(node).visibility !== 'visible') continue
      all.push(readActor(node, { left: 0, top: 0 }, material))
    }
    const scene = visibleScene(all, view, material, settings.keyPower)
    const visible = view.right > view.left && view.bottom > view.top
    const lit = settings.keyPower > 0 || scene.actors.some(a => a.sources.some(s => s.power > 0))
    const active = visible && lit && (scene.actors.length || !overlay)
    layer.hidden = !visible || (!active && overlay)
    layer.style.backgroundColor = !overlay && !lit ? 'black' : 'transparent'
    canvas.style.display = active ? 'block' : 'none'
    if (active) {
      canvas.style.left = (scene.left - box.left) + 'px'
      canvas.style.top = (scene.top - box.top) + 'px'
      canvas.style.width = scene.w + 'px'
      canvas.style.height = scene.h + 'px'
      const key = JSON.stringify([scene.w, scene.h, settings, scene.actors], (k, v) => k === 'glyph' ? v?.layer : v)
      if (key !== last) {
        last = key
        if (!gl && !cpu) open()
        try { (gl || cpu).draw(scene.actors, scene.w, scene.h, settings) }
        catch (e) {
          if (!gl) { status('error', e); return }
          cpuFallback(e)
          cpu.draw(scene.actors, scene.w, scene.h, settings)
        }
      }
    } else last = ''
    // Animate CSS custom properties, layout and transformed ancestors only while in motion.
    if (elements.size && doc.getAnimations().some(a => {
      const t = a.effect?.target
      return a.playState === 'running' && t && (t === root || [...elements].some(n => t === n || t.contains(n)))
    })) refresh()
  }
  function refresh() {
    if (!frame && !paused && !stopped) frame = win.requestAnimationFrame(render)
  }
  const sizes = new ResizeObserver(refresh)
  sizes.observe(stage || root)
  function register(node) {
    if (elements.has(node) || (stage && !stage.contains(node))) return
    elements.add(node); sizes.observe(node)
  }
  function scan(node) {
    if (node.nodeType !== 1) return
    if (node.matches(selector)) register(node)
    node.querySelectorAll(selector).forEach(register)
  }
  scan(host)
  const changes = new MutationObserver(records => {
    let dirty = false
    for (const r of records) {
      if (layer.contains(r.target)) continue
      dirty = true
      if (r.type === 'childList') for (const n of r.addedNodes) scan(n)
      else if (r.target.matches(selector)) register(r.target)
    }
    if (!dirty) return
    for (const node of elements) if (!host.contains(node) || !node.matches(selector)) {
      elements.delete(node); sizes.unobserve(node)
    }
    refresh()
  })
  changes.observe(root, { subtree: true, childList: true, attributes: true })
  for (const event of ['scroll','focusin','focusout','pointerover','pointerout','pointerdown','pointerup',
    'input','change','animationstart','animationend','animationcancel','transitionrun','transitionend','visibilitychange'])
    doc.addEventListener(event, refresh, { ...listeners, capture: true, passive: true })
  win.addEventListener('resize', refresh, listeners)
  win.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', refresh, listeners)
  doc.fonts?.addEventListener('loadingdone', refresh, listeners)
  refresh()
  return { owners: 0, refresh,
    diagnostics: { material, get renderer() { return gl }, get mode() { return mode },
      suspend() { paused = true }, resume() { paused = false; last = ''; refresh() } },
    stop() {
      stopped = true
      controller.abort(); changes.disconnect(); sizes.disconnect(); win.cancelAnimationFrame(frame)
      gl?.dispose(); cpu?.dispose(); elements.clear(); layer.remove()
    } }
}
