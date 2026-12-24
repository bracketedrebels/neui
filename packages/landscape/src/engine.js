import { modify } from './intervals.js'
import { config, wholePath, modifiers } from 'virtual:landscape'
import { defaults, token } from './policy.mjs'
import { geometry, prepareText } from './geometry.js'
import { zones } from './kernel.js'
import { paint } from './paint.js'
import { renderer } from './gpu.js'
import { frameCache, pinnedLamps } from './slices.js'
const swatch = document.createElement('canvas').getContext('2d', { willReadFrequently: true }),
  colors = new Map()
function rgb(css) {
  if (!colors.has(css)) {
    swatch.clearRect(0, 0, 1, 1)
    swatch.fillStyle = '#fff'
    swatch.fillStyle = css
    swatch.fillRect(0, 0, 1, 1)
    if (colors.size > 128) colors.clear()
    colors.set(
      css,
      Array.from(swatch.getImageData(0, 0, 1, 1).data.slice(0, 3), (v) => v / 255),
    )
  }
  return colors.get(css)
}
function lamps(read, width) {
  return [1, 2].map((n) => {
    const val = (k) => read('lamp-' + n + '-' + k),
      num = (k) => parseFloat(val(k)),
      pct = (k) => Math.min(1, Math.max(0, num(k) / 100))
    const w = Math.min(width, Math.max(0, num('w')))
    return {
      power: Math.max(0, num('power')),
      color: rgb(val('color')),
      w,
      at: pct('at'),
      len: pct('len'),
      r: Math.max(1, num('r')),
      in: pct('in'),
      out: pct('out'),
      soft: Math.max(0.001, pct('soft')),
      offset: (n === 1 ? -1 : 1) * ((width - w) / 2 + num('offset')),
    }
  })
}
import { executor } from './executor.js'
import { observe } from './observer.js'
const { marker, fixed, scales, canvasId } = config
if (modifiers && CSS.registerProperty) {
  for (const { at, len, kind } of modifiers) {
    const length = kind === 'freeze'
    for (const key of length ? ['freeze-top', 'freeze-bottom', 'freeze-pad'] : [at, len]) {
      try {
        CSS.registerProperty({
          name: '--ls-' + key, syntax: length ? '<length>' : '<percentage>', inherits: false,
          initialValue: key === 'freeze-pad' ? '4px' : length ? '0px' : '0%',
        })
      } catch (e) {
        if (e.name !== 'InvalidModificationError') throw e
      }
    }
  }
}
for (const [k, list] of Object.entries(scales)) {
  const initial = token(list.includes(defaults[k]) ? defaults[k] : list[0])
  if (CSS.registerProperty)
    try {
      CSS.registerProperty({
        name: '--ls-' + k,
        syntax: list.map(token).join(' | '),
        inherits: false,
        initialValue: initial,
      })
    } catch (e) {
      if (e.name !== 'InvalidModificationError') throw e
    }
}
if (!('sun-angle' in fixed) && !scales['sun-angle'] && CSS.registerProperty) {
  try {
    CSS.registerProperty({
      name: '--ls-sun-angle',
      syntax: '<angle>',
      inherits: false,
      initialValue: defaults['sun-angle'],
    })
  } catch (e) {
    if (e.name !== 'InvalidModificationError') throw e
  }
}
for (const [k, syntax] of [
  ...Object.keys(defaults)
    .filter((k) => !['end', 'end-scope', 'shape', 'sun-angle', 'enabled', 'source', 'text-method', 'width'].includes(k))
    .map((k) => [
      k,
      k === 'lift'
        ? '<number> | <length>'
        : k.endsWith('color')
          ? '<color>'
          : defaults[k].endsWith('%')
            ? '<percentage>'
            : defaults[k].endsWith('px')
              ? '<length>'
              : '<number>',
    ]),
  ['end-scope', 'path | stroke'],
  ['end', '<length>'],
  ['shape', '<number>'],
]) {
  if (!(k in fixed) && !scales[k] && CSS.registerProperty)
    try {
      CSS.registerProperty({ name: '--ls-' + k, syntax, inherits: false, initialValue: defaults[k] })
    } catch (e) {
      if (e.name !== 'InvalidModificationError') throw e
    }
}
export function reader(el) {
  const style = getComputedStyle(el)
  return (k) => {
    if (k in fixed) return fixed[k]
    // Serialized pixel values lose precision on a long scroller. A fixed
    // header must land at the same coordinate on either side of 1000px.
    if ((k === 'inset-top' || k === 'inset-bottom') && !scales[k]) {
      const length = el.computedStyleMap?.().get('--ls-' + k)
      if (length?.unit === 'px') return length.value
    }
    const v = style.getPropertyValue('--ls-' + k).trim()
    if (scales[k])
      return scales[k].find((n) => token(n) === v) ?? (scales[k].includes(defaults[k]) ? defaults[k] : scales[k][0])
    return v || defaults[k]
  }
}
export function mount(root, report, exec = executor(), supplied) {
  const frames = frameCache(swatch)
  let gpu = null,
    previousKey,
    anchor,
    anchorTop,
    presented
  let motion = false,
    target,
    auto,
    ctx,
    raf,
    busy = false,
    pending = false,
    dead = false,
    debug = false,
    full = false,
    last = [],
    version = 0
  const ro = new ResizeObserver(invalidate)
  function lost(event) {
    event.preventDefault()
  }
  function restore() {
    presented = undefined
    // All GPU resources were invalidated, but the solved fields are still valid.
    gpu = renderer(target)
    ctx = gpu?.context || target.getContext('2d')
    invalidate()
  }
  function release() {
    frames.clear()
    target.removeEventListener('webglcontextlost', lost)
    target.removeEventListener('webglcontextrestored', restore)
    if (gpu?.context) {
      ctx.bindFramebuffer(ctx.FRAMEBUFFER, null)
      ctx.clearColor(0, 0, 0, 0)
      ctx.clear(ctx.COLOR_BUFFER_BIT)
    } else if (ctx) {
      ctx.resetTransform()
      ctx.clearRect(0, 0, target.width, target.height)
    }
    gpu?.dispose()
    gpu = null
  }
  function bind() {
    let el = supplied || document.getElementById(canvasId)
    if (!(el instanceof HTMLCanvasElement)) {
      if (!auto?.isConnected) {
        auto = document.createElement('canvas')
        auto.dataset.neuiLandscapeAuto = ''
        auto.setAttribute('aria-hidden', 'true')
        auto.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none'
        document.body.append(auto)
      }
      el = auto
    }
    if (el === target) return
    if (target) {
      ro.unobserve(target)
      release()
    }
    if (el !== auto) {
      auto?.remove()
      auto = null
    }
    target = el
    anchor = undefined
    anchorTop = undefined
    presented = undefined
    try {
      gpu = renderer(el)
    } catch (e) {
      console.error(e)
    }
    ctx = gpu?.context || el.getContext('2d')
    if (gpu?.context) {
      el.addEventListener('webglcontextlost', lost)
      el.addEventListener('webglcontextrestored', restore)
    }
    ro.observe(el)
    invalidate()
  }
  const mo = new MutationObserver(bind)
  if (!supplied)
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['id'] })
  const tracker = observe(root, marker, invalidate)
  const tween = new WeakMap()
  function elevation(el, z) {
    if (!scales.elevation) return z
    const s = getComputedStyle(el),
      old = tween.get(el)
    if (!old) {
      tween.set(el, { z, value: z })
      return z
    }
    if (old.z !== z) {
      old.from = old.value
      old.z = z
      old.time = performance.now()
      old.ms = s.transitionProperty
        .split(',')
        .map((p) => p.trim())
        .some((p) => ['all', '--ls-elevation'].includes(p))
        ? parseFloat(s.transitionDuration) * 1000
        : 0
    }
    const a = old.ms ? Math.min(1, (performance.now() - old.time) / old.ms) : 1
    if (a < 1) pending = true
    return (old.value = a === 1 ? z : old.from + (z - old.from) * a)
  }
  function detachLight() {
    target.style.positionAnchor = ''
    target.style.positionVisibility = ''
    target.style.top = '0px'
    target.style.height = '100%'
    anchor = undefined
    anchorTop = undefined
  }
  function invalidate() {
    if (dead) return
    pending = true
    if (!busy && !raf) raf = requestAnimationFrame(run)
  }
  async function run() {
    raf = 0
    busy = true
    pending = false
    try {
      // Let layout bindings synchronise their CSS inputs with this snapshot.
      root.dispatchEvent(new Event('landscape:beforemeasure'))
      if (dead) return
      if (anchor && (anchor.node !== document.activeElement || debug || getComputedStyle(anchor.node).anchorName !== '--ls-focus')) {
        detachLight()
      }
      const start = performance.now(),
        canvas = target,
        rect = canvas.getBoundingClientRect(),
        W = rect.width,
        H = rect.height
      if (!W || !H || !ctx || gpu?.context?.isContextLost()) return
      // The positioned canvas can still report the preceding anchor offset
      // during a viewport resize. Read the control in the same layout pass as
      // the contour. Ordinary moving controls rebase each new snapshot.
      const origin = anchor ? {
        left: rect.left,
        top: anchor.side ? anchor.node.getBoundingClientRect().top - anchorTop : 0,
      } : rect
      const scene = reader(root),
        sag = +scene('sag'),
        sun = +scene('sun'),
        angle = parseFloat(scene('sun-angle'))
      const items = [],
        snapshot = []
      for (const el of tracker.nodes) {
        const read = reader(el)
        if (read('enabled') === 'off' || !el.getClientRects().length) continue
        if (read('source') === 'text') await prepareText()
        if (dead) return
        const base = geometry(el, read, origin)
        const g = base && modifiers ? modify(base, read, modifiers) : base
        if (!g) continue
        g.z = elevation(el, g.z)
        g.whole = wholePath(read)
        g.end = g.closed || (g.source?.closed && g.whole) ? 0 : Math.max(0, parseFloat(read('end')) || 0)
        g.shape = g.end ? Math.min(3, Math.max(-3, parseFloat(read('shape')) || 0)) : 0
        g.lamps = lamps(read, g.width)
        g.bevel = Math.max(0, parseFloat(read('bevel')))
        g.edge = Math.max(0, parseFloat(read('edge')) / 100)
        items.push(g)
        snapshot.push({ el, g })
      }
      const input = items.map(({ segments, width, z, end, shape, L, paths, whole }) => ({
        segments,
        width,
        z,
        end,
        shape,
        L,
        paths,
        whole,
      }))
      const key = JSON.stringify([
        W,
        H,
        full,
        sag,
        items.map((g) => [g.geomKey, g.width, g.z, g.end, g.shape, g.whole]),
      ])
      const reused = key === previousKey
      const dispatched = performance.now()
      let fields = last,
        fallback = false
      if (!reused) {
        const boxes = zones(input, sag, W, H, full)
        // Pure grooves have a flat field, independent of their scroll position.
        fields = boxes.length ? await Promise.all(boxes.map((b) => exec.run(b))) : emptyFields
        fallback = !full && sag > 0 && fields.some((f) => f.leak || f.err >= 0.0004)
        if (fallback) fields = await Promise.all(zones(input, sag, W, H, true).map((b) => exec.run(b)))
      }
      if (dead || canvas !== target || gpu?.context?.isContextLost()) return
      const ready = performance.now(),
        w = Math.round(W * devicePixelRatio),
        h = Math.round(H * devicePixelRatio)
      if (canvas.width !== w || canvas.height !== h) {
        presented = undefined
        canvas.width = w
        canvas.height = h
      }
      const settings = {
        sun,
        angle,
        sunColor: rgb(scene('sun-color')),
        amp: +scene('amp'),
        spec: +scene('spec'),
        lift: parseFloat(scene('lift')),
        direct: +scene('direct'),
        bounce: +scene('bounce'),
        filter: +scene('blur'),
      }
      function draw(shapes, light) {
        if (gpu?.context) gpu(ctx, fields, shapes, light, W, H)
        else {
          ctx.setTransform(w / W, 0, 0, h / H, 0, 0)
          paint(ctx, fields, shapes, light, debug, gpu, W, H)
        }
      }
      const local = canvas === auto && !fields.length && !debug
        ? frames.prepare(items, settings, canvas, W, H, sample => draw([sample], settings))
        : frames.clear()
      // The unlit material moves natively with its owners. Only emission
      // needs the live scene when a local box has a powered lamp.
      const shapes = local ? items.filter(g => g.lamps.some(l => l.power)) : items
      const light = local ? { ...settings, sun: 0 } : settings
      const focus = local && shapes.length === 1 && document.activeElement
      const style = focus && shapes[0].el.contains(focus) && getComputedStyle(focus)
      if (style && style.anchorName === '--ls-focus') {
        const y = focus.getBoundingClientRect().top
        if (!anchor) {
          const side = style.getPropertyValue('--ls-freeze-anchor').trim()
          const pinned = (side === 'top' || side === 'bottom') && y >= 0 && y < H
          // Keep the original pixel scale. A percentage height would resize
          // the old bitmap while the anchor also moves it with its control.
          if (pinned) canvas.style.height = H + 'px'
          canvas.style.positionAnchor = '--ls-focus'
          canvas.style.positionVisibility = 'always'
          anchor = { node: focus, side: pinned ? side : null }
        }
        if (anchorTop === undefined || (!anchor.side && anchorTop !== y)) {
          canvas.style.top = `calc(anchor(top, ${y}px) - ${y}px)`
          anchorTop = y
        }
      } else if (anchor) {
        detachLight()
        // The shared pass must measure all shapes in viewport coordinates.
        // Discard any result computed in the previous light's coordinate system.
        if (origin.top || H !== canvas.getBoundingClientRect().height) {
          presented = undefined
          invalidate()
          return
        }
      }
      const pinned = anchor?.side && pinnedLamps(shapes[0], anchor.side)
      const presentation = canvas === auto && JSON.stringify([
        w, h, light, debug, !!local, pinned || shapes.map((g) => [g.bevel, g.edge, g.lamps]),
      ])
      if ((!reused && !pinned && (!local || shapes.length)) || local?.painted || !presentation || presentation !== presented) {
        draw(shapes, light)
        presented = presentation
      }
      previousKey = key
      last = fields
      report({
        snapshot,
        threads: exec.threads,
        boxes: fields.length,
        fallback,
        ms: performance.now() - start,
        solve: reused ? 0 : ready - dispatched,
        renderer: gpu ? 'WebGL 2' : 'CPU',
        reused,
        version: ++version,
        stamp: start,
      })
    } catch (e) {
      console.error(e)
      report({ error: e.message })
    } finally {
      busy = false
      if (motion) motion = root.getAnimations({ subtree: true }).some((a) => a.playState === 'running')
      if (pending || motion) invalidate()
    }
  }
  bind()
  const watch = ['resize', 'scroll', 'transitionrun', 'transitionend', 'animationstart', 'animationend']
  const onEvent = (e) => {
    if (e.type === 'scroll' || e.type === 'resize') return invalidate()
    if (e.target instanceof Node && root.contains(e.target)) {
      motion = true
      invalidate()
    }
  }
  for (const k of watch) window.addEventListener(k, onEvent, true)

  return {
    invalidate,
    get fields() {
      return last
    },
    set debug(x) {
      debug = x
      invalidate()
    },
    set full(x) {
      full = x
      invalidate()
    },
    dispose() {
      if (dead) return
      dead = true
      release()
      for (const k of watch) window.removeEventListener(k, onEvent, true)
      mo.disconnect()
      ro.disconnect()
      tracker.dispose()
      exec.dispose()
      cancelAnimationFrame(raf)
      auto?.remove()
    },
  }
}

const emptyFields = []
