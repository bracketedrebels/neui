import { modify } from './intervals.js'
import { config, wholePath, modifiers } from 'virtual:landscape'
import { defaults, token } from './policy.mjs'
import { geometry, prepareText } from './geometry.js'
import { zones } from './kernel.js'
import { connect } from './backend.js'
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
  for (const { at, len } of modifiers)
    for (const key of [at, len]) {
      try {
        CSS.registerProperty({ name: '--ls-' + key, syntax: '<percentage>', inherits: false, initialValue: '0%' })
      } catch (e) {
        if (e.name !== 'InvalidModificationError') throw e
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
    const v = style.getPropertyValue('--ls-' + k).trim()
    if (scales[k])
      return scales[k].find((n) => token(n) === v) ?? (scales[k].includes(defaults[k]) ? defaults[k] : scales[k][0])
    return v || defaults[k]
  }
}
export function mount(root, report, exec = executor(), supplied) {
  let backend,
    generation = 0,
    previousKey
  let motion = false,
    target,
    auto,
    raf,
    busy = false,
    pending = false,
    dead = false,
    debug = false,
    full = false,
    last = [],
    version = 0
  const ro = new ResizeObserver(invalidate)
  function release() {
    generation++
    backend?.dispose()
    backend = undefined
  }
  async function start() {
    release()
    const id = generation
    const current = () => !dead && id === generation
    try {
      const ready = await connect(target, current, start)
      if (!current()) return ready?.dispose()
      backend = ready
      invalidate()
    } catch (error) {
      if (current()) {
        console.error(error)
        report({ error: error.message })
      }
    }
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
    if (target) ro.unobserve(target)
    if (el !== auto) {
      auto?.remove()
      auto = null
    }
    target = el
    ro.observe(el)
    start()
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
  function invalidate() {
    if (dead || !backend) return
    pending = true
    if (!busy && !raf) raf = requestAnimationFrame(run)
  }
  async function run() {
    raf = 0
    busy = true
    pending = false
    try {
      const start = performance.now(),
        canvas = target,
        active = backend,
        rect = canvas.getBoundingClientRect(),
        W = rect.width,
        H = rect.height
      if (!W || !H || !active || active.lost()) return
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
        const base = geometry(el, read, rect)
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
        fields = await Promise.all(boxes.map((b) => exec.run(b)))
        fallback = !full && sag > 0 && fields.some((f) => f.leak || f.err >= 0.0004)
        if (fallback) fields = await Promise.all(zones(input, sag, W, H, true).map((b) => exec.run(b)))
      }
      if (dead || active !== backend || active.lost()) return
      const ready = performance.now(),
        w = Math.round(W * devicePixelRatio),
        h = Math.round(H * devicePixelRatio)
      if (canvas.width !== w || canvas.height !== h) {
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
      active.draw(fields, items, settings, W, H, debug)
      previousKey = key
      last = fields
      report({
        snapshot,
        threads: exec.threads,
        boxes: fields.length,
        fallback,
        ms: performance.now() - start,
        solve: reused ? 0 : ready - dispatched,
        renderer: active.name,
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
