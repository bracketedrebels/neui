import { createSurfaceRenderer } from './renderer.js'
import { createPreviewCanvas } from './preview-canvas.js'
import { hasLocalLight, readBackdrop, readActor, stableCssPixel, unpackMaterial } from './scene.js'
import { scrollAxis, visibleScene } from './visibility.js'
import { installations } from './registry.js'

const selector = '.neui-landscape,[data-neui-landscape]'
const defaults = { tension: 0.58, maxFaceCurvature: 0.55, fieldSize: 129, glyphs: {} }

export function mountLandscape(doc = document, config = defaults) {
  let entry = installations.get(doc)
  if (!entry) {
    const material = unpackMaterial(config)
    entry = config.canvasSelector === undefined ? install(doc, material) : followCanvas(doc, material)
    installations.set(doc, entry)
  }
  entry.owners++
  let released = false
  return {
    refresh: entry.refresh,
    dispose() {
      if (released) return
      released = true
      if (--entry.owners === 0) {
        entry.stop()
        installations.delete(doc)
      }
    },
  }
}

function followCanvas(doc, material) {
  const selector = material.canvasSelector
  let node,
    scene,
    stage,
    solid,
    paused = false
  function match() {
    const first = doc.querySelector(selector)
    const next = first instanceof doc.defaultView.HTMLCanvasElement ? first : null
    const nextStage = next?.closest('[data-neui-landscape-stage]')
    const nextSolid = nextStage?.hasAttribute('data-neui-landscape-solid')
    if (node === next && stage === nextStage && solid === nextSolid) return
    scene?.stop()
    node = next
    stage = nextStage
    solid = nextSolid
    scene = node ? install(doc, material, node) : undefined
    if (paused) scene?.diagnostics.suspend()
  }
  match()
  const observer = new MutationObserver(match)
  observer.observe(doc.documentElement, { subtree: true, childList: true, attributes: true })
  return {
    owners: 0,
    refresh() {
      match()
      scene?.refresh()
    },
    diagnostics: {
      material,
      get renderer() {
        return scene?.diagnostics.renderer
      },
      get mode() {
        return scene?.diagnostics.mode ?? 'idle'
      },
      suspend() {
        paused = true
        scene?.diagnostics.suspend()
      },
      resume() {
        paused = false
        scene?.diagnostics.resume()
      },
    },
    stop() {
      observer.disconnect()
      scene?.stop()
    },
  }
}

function install(doc, material, authored) {
  const win = doc.defaultView
  const root = doc.documentElement
  const stage = authored
    ? authored.closest('[data-neui-landscape-stage]')
    : doc.querySelector('[data-neui-landscape-stage]')
  const host = stage || doc.body
  const overlay = !stage?.hasAttribute('data-neui-landscape-solid')
  let pageProbe
  function pageColor() {
    // Let the browser resolve its own page colour, including color-scheme and forced colours.
    if (!pageProbe) {
      pageProbe = doc.createElement('span')
      pageProbe.style.cssText = 'display:none!important;background-color:Canvas!important'
      root.append(pageProbe)
    }
    return win.getComputedStyle(pageProbe).backgroundColor
  }
  function makeCanvas() {
    const c = doc.createElement('canvas')
    c.setAttribute('data-neui-landscape-canvas', '')
    c.setAttribute('aria-hidden', 'true')
    c.style.cssText = 'pointer-events:none;position:absolute;display:block'
    return c
  }
  let canvas = authored ?? makeCanvas()
  const layer = authored ? null : doc.createElement('div')
  if (layer) {
    layer.setAttribute('data-neui-landscape-layer', '')
    layer.setAttribute('aria-hidden', 'true')
    layer.style.cssText =
      'pointer-events:none;overflow:hidden;position:' +
      (stage ? 'absolute' : 'fixed') +
      ';inset:0;z-index:var(--neui-landscape-z,2147483646)'
    layer.append(canvas)
    host.prepend(layer)
  }
  const elements = new Set()
  const previousActors = new WeakMap()
  const controller = new AbortController()
  const listeners = { signal: controller.signal }
  let anchor, previousBounds, scrollX, scrollY, lastCrop
  let scrolled = false
  let gl,
    cpu,
    boxWidth,
    boxHeight,
    frame = 0,
    last = '',
    stopped = false,
    paused = false,
    mode = 'idle'
  function status(value, error) {
    mode = value
    doc.dispatchEvent(new CustomEvent('neui-landscape-status', { detail: { mode, reason: error?.message || '' } }))
  }
  function cpuFallback(error) {
    gl?.dispose()
    gl = undefined
    if (!authored) {
      const replacement = makeCanvas()
      replacement.style.cssText = canvas.style.cssText
      canvas.replaceWith(replacement)
      canvas = replacement
    }
    try {
      cpu = createPreviewCanvas(
        canvas,
        material,
        () => {},
        (e) => status('error', e),
        overlay,
        !!authored || overlay,
      )
      status('cpu', error)
    } catch {
      status('error', error)
    }
  }
  function open() {
    try {
      gl = createSurfaceRenderer(canvas, material, overlay, !!authored || overlay)
      status('webgl2')
    } catch (e) {
      cpuFallback(e)
    }
  }
  const original = canvas
  original.addEventListener(
    'webglcontextlost',
    (e) => {
      e.preventDefault()
      if (authored) {
        gl?.dispose()
        gl = undefined
        status('lost')
      } else cpuFallback(Error('Контекст WebGL потерян'))
      last = ''
      refresh()
    },
    listeners,
  )
  original.addEventListener(
    'webglcontextrestored',
    () => {
      cpu?.dispose()
      cpu = undefined
      if (canvas !== original) {
        canvas.replaceWith(original)
        canvas = original
      }
      status('idle')
      last = ''
      refresh()
    },
    listeners,
  )
  function clearAuthored() {
    // Cancel outstanding worker frames and GPU refinement before clearing the borrowed bitmap.
    gl?.dispose(true)
    cpu?.dispose(true)
    gl = cpu = undefined
    status('idle')
  }
  function paint() {
    const css = win.getComputedStyle(authored || stage || root)
    const box = authored
      ? contentRect(authored, css)
      : (stage?.getBoundingClientRect() ?? { left: 0, top: 0, width: win.innerWidth, height: win.innerHeight })
    // Keep the pixel grid attached to the canvas. Scrolling can translate both it and its actors
    // by a fraction of a CSS pixel without changing any geometry or illumination in the bitmap.
    const view = {
      left: Math.max(0, -box.left),
      top: Math.max(0, -box.top),
      right: Math.min(box.width, win.innerWidth - box.left),
      bottom: Math.min(box.height, win.innerHeight - box.top),
    }
    if (view.right <= view.left || view.bottom <= view.top) return
    boxWidth = stableCssPixel(box.width, boxWidth)
    boxHeight = stableCssPixel(box.height, boxHeight)
    const power = parseFloat(css.getPropertyValue('--neui-global-light-power'))
    const angle = parseFloat(css.getPropertyValue('--neui-global-light-angle'))
    const settings = {
      angle: Number.isFinite(angle) ? angle : 315,
      keyPower: Number.isFinite(power) ? Math.max(0, power) : 1,
      smooth: css.getPropertyValue('--neui-smooth-joints').trim() === 'on',
      dpr: win.devicePixelRatio || 1,
    }
    const actors = new Map()
    let movingX = false, movingY = false
    for (const node of elements) {
      const style = win.getComputedStyle(node)
      if (style.visibility !== 'visible') continue
      const previous = previousActors.get(node)
      const actor = readActor(node, box, material, previous, style)
      actors.set(node, actor)
      if (scrolled && previous && (!anchor || node === anchor) && (actor.x !== previous.x || actor.y !== previous.y)) {
        anchor = node
        movingX = actor.x !== previous.x
        movingY = actor.y !== previous.y
      }
    }
    // Bound a large injected stage to the viewport, but keep a small stage intact at the screen edge.
    const bounds = authored || (boxWidth <= win.innerWidth && boxHeight <= win.innerHeight)
      ? { left: 0, top: 0, right: boxWidth, bottom: boxHeight }
      : view
    // Keep a bounded, overlapping slice in the scrolling content's coordinates. The
    // renderer can present a different crop until the viewport leaves that slice.
    if (!actors.has(anchor)) anchor = undefined
    const x = actors.get(anchor)?.x ?? 0, y = actors.get(anchor)?.y ?? 0
    const left = bounds.left - x, top = bounds.top - y
    scrollX = scrollAxis(left, bounds.right - bounds.left, scrollX,
      scrolled && (movingX || previousBounds && bounds.left !== previousBounds.left))
    scrollY = scrollAxis(top, bounds.bottom - bounds.top, scrollY,
      scrolled && (movingY || previousBounds && bounds.top !== previousBounds.top))
    previousBounds = bounds
    scrolled = false
    const originX = scrollX ? x : 0, originY = scrollY ? y : 0
    const window = {
      left: scrollX?.start ?? bounds.left, right: scrollX?.end ?? bounds.right,
      top: scrollY?.start ?? bounds.top, bottom: scrollY?.end ?? bounds.bottom,
    }
    for (const [node, actor] of actors) {
      const previous = previousActors.get(node)
      const localX = stableCssPixel(actor.x - originX, previous?.localX)
      const localY = stableCssPixel(actor.y - originY, previous?.localY)
      previousActors.set(node, { x: actor.x, y: actor.y, w: actor.w, h: actor.h, localX, localY })
      actor.x = localX
      actor.y = localY
    }
    const scene = visibleScene([...actors.values()], window, material, settings.keyPower, !!scrollX, !!scrollY)
    scene.left += originX
    scene.top += originY
    const lit = settings.keyPower > 0 || scene.actors.some(hasLocalLight)
    const active = lit && (scene.actors.length || !overlay)
    if (layer) {
      layer.hidden = !active && overlay
      layer.style.backgroundColor = !overlay && !lit ? 'black' : 'transparent'
      canvas.style.display = active ? 'block' : 'none'
      if (active) {
        canvas.style.left = scene.left + 'px'
        canvas.style.top = scene.top + 'px'
        canvas.style.width = scene.w + 'px'
        canvas.style.height = scene.h + 'px'
      }
    }
    if (authored) {
      settings.crop = {
        x: -scene.left,
        y: -scene.top,
        w: boxWidth,
        h: boxHeight,
        pixelsW: canvas.width,
        pixelsH: canvas.height,
      }
      settings.dpr = Math.min(settings.dpr, Math.max(canvas.width / boxWidth, canvas.height / boxHeight))
    }
    const drawable = (active || (authored && !overlay)) && (!authored || (canvas.width && canvas.height))
    if (drawable && mode !== 'lost') {
      settings.backdrop = readBackdrop(authored || host, pageColor)
      const { crop, ...lighting } = settings
      const cropKey = JSON.stringify(crop)
      const key = JSON.stringify([scene.w, scene.h, lighting, scene.actors], (k, v) => (k === 'glyph' ? v?.layer : v))
      if (key !== last) {
        last = key
        lastCrop = cropKey
        if (!gl && !cpu && mode !== 'error') open()
        try {
          ;(gl || cpu)?.draw(scene.actors, scene.w, scene.h, settings)
        } catch (e) {
          if (!gl) {
            status('error', e)
            return
          }
          cpuFallback(e)
          cpu?.draw(scene.actors, scene.w, scene.h, settings)
        }
      } else if (crop && cropKey !== lastCrop) {
        lastCrop = cropKey
        ;(gl || cpu)?.present(crop)
      }
    } else {
      if (authored && (gl || cpu)) clearAuthored()
      last = ''
    }
  }
  function render() {
    frame = 0
    if (paused || stopped || doc.hidden) return
    paint()
    // Animate CSS custom properties, layout and transformed ancestors only while in motion.
    if (
      elements.size &&
      doc.getAnimations().some((a) => {
        const t = a.effect?.target
        return (
          a.playState === 'running' &&
          t &&
          (t === root || (authored && t.contains(authored)) || [...elements].some((n) => t === n || t.contains(n)))
        )
      })
    )
      refresh()
  }
  function refresh() {
    if (!frame && !paused && !stopped) frame = win.requestAnimationFrame(render)
  }
  const sizes = new ResizeObserver(refresh)
  sizes.observe(stage || root)
  if (authored) sizes.observe(authored)
  function register(node) {
    if (elements.has(node) || (stage && !stage.contains(node))) return
    elements.add(node)
    sizes.observe(node)
  }
  function scan(node) {
    if (node.nodeType !== 1) return
    if (node.matches(selector)) register(node)
    node.querySelectorAll(selector).forEach(register)
  }
  scan(host)
  const changes = new MutationObserver((records) => {
    let dirty = false
    for (const r of records) {
      if (layer?.contains(r.target)) continue
      dirty = true
      // Setting either bitmap dimension clears an authored canvas, even when the value is unchanged.
      if (r.target === authored && (r.attributeName === 'width' || r.attributeName === 'height')) last = ''
      if (r.type === 'childList') for (const n of r.addedNodes) scan(n)
      else if (r.target.matches(selector)) register(r.target)
    }
    if (!dirty) return
    for (const node of elements)
      if (!host.contains(node) || !node.matches(selector)) {
        elements.delete(node)
        sizes.unobserve(node)
      }
    refresh()
  })
  changes.observe(root, { subtree: true, childList: true, attributes: true })
  doc.addEventListener('scroll', () => {
    scrolled = true
    refresh()
  }, { ...listeners, capture: true, passive: true })
  for (const event of [
    'focusin',
    'focusout',
    'pointerover',
    'pointerout',
    'pointerdown',
    'pointerup',
    'input',
    'change',
    'animationstart',
    'animationend',
    'animationcancel',
    'transitionrun',
    'transitionend',
    'visibilitychange',
  ])
    doc.addEventListener(event, refresh, { ...listeners, capture: true, passive: true })
  win.addEventListener('resize', refresh, listeners)
  win.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', refresh, listeners)
  doc.fonts?.addEventListener('loadingdone', refresh, listeners)
  refresh()
  return {
    owners: 0,
    refresh,
    diagnostics: {
      material,
      get renderer() {
        return gl
      },
      get mode() {
        return mode
      },
      suspend() {
        paused = true
      },
      resume() {
        paused = false
        last = ''
        refresh()
      },
    },
    stop() {
      stopped = true
      controller.abort()
      changes.disconnect()
      sizes.disconnect()
      win.cancelAnimationFrame(frame)
      if (authored && (gl || cpu)) clearAuthored()
      else {
        gl?.dispose()
        cpu?.dispose()
      }
      elements.clear()
      layer?.remove()
      pageProbe?.remove()
    },
  }
}

// A canvas draws into its CSS content box. getBoundingClientRect includes its border and padding.
function contentRect(canvas, css) {
  const box = canvas.getBoundingClientRect()
  const inset = (side) => parseFloat(css['border' + side + 'Width']) + parseFloat(css['padding' + side])
  const l = inset('Left'),
    r = inset('Right'),
    t = inset('Top'),
    b = inset('Bottom')
  if (!(l || r || t || b)) return box
  const sx = canvas.offsetWidth ? box.width / canvas.offsetWidth : 1
  const sy = canvas.offsetHeight ? box.height / canvas.offsetHeight : 1
  const left = box.left + l * sx,
    top = box.top + t * sy
  const right = box.right - r * sx,
    bottom = box.bottom - b * sy
  return { left, top, right, bottom, width: right - left, height: bottom - top }
}
