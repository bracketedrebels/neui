import { attach, attachLights, referenceFrame } from './reference.js'
import { observe } from './observer.js'
import { executor } from './executor.js'
import { EMPTY, from, mergeMap, of } from 'rxjs'
import { describe } from './descriptor.js'
import { frameLoop, prepareGeometry } from './pipeline.js'
import { discretize } from './discretize.js'
import { trim } from './intervals.js'
import { config, wholePath, modules } from 'virtual:landscape'
import { attachments, defaults, token } from './policy.mjs'
import { geometry, prepareText } from './geometry.js'
import { zones } from './kernel.js'
import { connect } from './backend.js'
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
export function mount(root, report, exec = executor(), supplied, plugins = [], scrollTimeline = false) {
  plugins = [...modules.map((m) => m.create()), ...plugins]
  const prepare = prepareGeometry(plugins)
  let reference, backend,
    generation = 0,
    previousKey,
    previousLayout
  let motion = false,
    target,
    auto,
    textReady = false,
    dead = false,
    debug = false,
    full = false,
    last = [],
    version = 0
  const ro = new ResizeObserver(() => {
    reference?.resize()
    invalidate()
  })
  function release() {
    frames.cancel()
    generation++
    reference?.dispose()
    reference = undefined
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
      if (scrollTimeline) reference = referenceFrame(target)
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
  const tracker = observe(root, marker, invalidate, scrollTimeline ? () => {
    if (dead || !backend) return
    frames.remeasure()
  } : undefined)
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
    if (a < 1) invalidate()
    return (old.value = a === 1 ? z : old.from + (z - old.from) * a)
  }
  const frames = frameLoop({
    measure,
    solve,
    draw,
    plugins,
    report,
    failed(error) {
      console.error(error)
      report({ error: String(error?.message ?? error) })
    },
    moving() {
      if (!backend || dead) return false
      if (motion) motion = root.getAnimations({ subtree: true }).some((a) => a.playState === 'running' && (!reference || a.timeline === document.timeline))
      return motion && !backend.busy?.(invalidate)
    },
  })
  function invalidate() {
    if (!dead && backend) frames.invalidate()
  }
  function measure(before, structural) {
    const start = performance.now(),
      canvas = target,
      active = backend
    if (!active || active.lost() || active.busy?.(invalidate)) return EMPTY
    const snapshot = reference?.capture()
    // Never measure a canvas through its own presentation transform.
    const bounds = snapshot
      ? new DOMRectReadOnly(0, 0, canvas.clientWidth, canvas.clientHeight)
      : canvas.getBoundingClientRect()
    const { width: W, height: H } = bounds
    if (!W || !H) return EMPTY
    const sources = []
    for (const el of tracker.nodes) {
      const read = reader(el)
      if (read('enabled') === 'off' || !el.getClientRects().length) continue
      // Restart the entire measurement once the font is ready. Never splice
      // measurements taken on different sides of an asynchronous boundary.
      if (!textReady && read('source') === 'text') {
        return from(prepareText()).pipe(
          mergeMap(() => {
            textReady = true
            return measure(before, structural)
          }),
        )
      }
      sources.push({ el, read })
    }
    const frame = { canvas, bounds, start, reference: snapshot }
    let origin = { left: bounds.left, top: bounds.top }
    for (const plugin of before) {
      origin = plugin.beforeMeasure(frame, origin) ?? origin
      if (!Number.isFinite(origin.left) || !Number.isFinite(origin.top)) throw new TypeError('Invalid frame origin')
    }
    const scene = reader(root),
      sag = +scene('sag'),
      sun = +scene('sun'),
      angle = parseFloat(scene('sun-angle'))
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
    const items = []
    const shapes = prepare({
      frame,
      viewport: snapshot ? { width: W, height: H } : { width: window.innerWidth, height: window.innerHeight },
      shapes: sources.map(({ el, read }) => {
        const shape = describe(el, read, modules)
        return snapshot ? attach(shape, read, snapshot.measured) : shape
      }),
    })
    for (const [i, { el, read }] of sources.entries()) {
      const g = geometry(el, read, origin, shapes[i])
      if (!g) continue
      g.properties = shapes[i].properties
      g.markers = shapes[i].markers
      g.z = elevation(el, g.z)
      g.whole = wholePath(read)
      g.end = Math.max(0, parseFloat(read('end')) || 0)
      g.shape = g.end || g.turns ? Math.min(3, Math.max(-3, parseFloat(read('shape')) || 0)) : 0
      g.lamps = lamps(read, g.width)
      if (snapshot) attachLights(g, shapes[i], read, snapshot.measured)
      g.bevel = Math.max(0, parseFloat(read('bevel')))
      g.edge = Math.max(0, parseFloat(read('edge')) / 100)
      items.push(g)
    }
    return of({ frame, structural, origin, active, W, H, items, settings, sag, full, debug })
  }
  function solve(state) {
    const { W, H, sag, full } = state
    const items = [],
      snapshot = []
    for (const base of state.items) {
      if (base.masks?.some(coversPath) || base.cuts?.some(coversPath)) continue
      const mesh = discretize(base)
      if (!mesh) continue
      const g = trim(mesh)
      if (!g) continue
      if (g.closed || (base.closed && g.whole)) {
        g.end = 0
        if (!g.turns) g.shape = 0
      }
      if (mesh !== g && g.z > 0 && mesh.paths.some((p) => p.loop))
        g.outline = { segments: mesh.segments, paths: mesh.paths }
      items.push(g)
      snapshot.push({ el: g.el, g })
    }
    state.items = items
    state.snapshot = snapshot
    const key = JSON.stringify([W, H, full, sag, items.map((g) => [g.geomKey, g.width, g.z, g.end, g.shape, g.whole])])
    state.key = key
    const cached = key === previousKey ? last : previousLayout?.key === key ? previousLayout.fields : undefined
    state.reused = !!cached
    if (cached) return of({ ...state, fields: cached, raw: cached, fallback: false, elapsed: 0 })
    const input = items.map(({ segments, outline, width, turns, z, end, shape, L, paths, whole }) => ({
      segments,
      outline,
      turns,
      width,
      z,
      end,
      shape,
      L,
      paths,
      whole,
    }))
    return solveZones(state, input)
  }
  async function solveZones(state, input) {
    const { sag, W, H, full } = state
    const dispatched = performance.now()
    const run = (wide) => Promise.all(zones(input, sag, W, H, wide).map((b) => exec.run(b)))
    let fields = await run(full)
    const fallback = !full && sag > 0 && fields.some((f) => f.leak || f.err >= 0.0004)
    if (fallback && !dead && state.active === backend) fields = await run(true)
    return { ...state, fields, raw: fields, fallback, elapsed: performance.now() - dispatched }
  }
  function draw({
    frame,
    structural,
    origin,
    active,
    W,
    H,
    items,
    settings,
    fields,
    raw,
    key,
    debug,
    snapshot,
    fallback,
    elapsed,
    reused,
  }) {
    if (dead || active !== backend || active.lost()) return
    const { canvas, start } = frame
    // Discard pending worker results when the drawing surface has resized.
    if (frame.reference && (canvas.clientWidth !== W || canvas.clientHeight !== H)) return invalidate()
    const w = Math.round(W * devicePixelRatio),
      h = Math.round(H * devicePixelRatio)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    active.draw(fields, items, settings, W, H, debug)
    reference?.present(frame.reference, items)
    // Keep at most one alternate layout across structural edits.
    if (key !== previousKey) {
      previousLayout = structural && previousKey ? { key: previousKey, fields: last } : undefined
    }
    previousKey = key
    last = raw
    const info = { renderer: active.name, boxes: fields.length, ms: performance.now() - start, reused }
    return {
      presentation: { frame, origin, ...info },
      diagnostics: {
        ...info,
        snapshot,
        threads: exec.threads,
        fallback,
        solve: elapsed,
        version: ++version,
        stamp: start,
      },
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
      frames.dispose()
      release()
      for (const k of watch) window.removeEventListener(k, onEvent, true)
      mo.disconnect()
      ro.disconnect()
      tracker.dispose()
      exec.dispose()
      auto?.remove()
    },
  }
}

function coversPath([start, end]) {
  return start === 0 && end === 1
}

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
      soft: pct('soft'),
      offset: (n === 1 ? -1 : 1) * ((width - w) / 2 + num('offset')),
    }
  })
}
const { marker, fixed, scales, canvasId } = config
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

if (CSS.registerProperty) for (const key of attachments) {
  try {
    CSS.registerProperty({ name: '--ls-' + key, inherits: false, syntax: '<number> | auto', initialValue: key === 'attachment' ? '0' : 'auto' })
  } catch (error) {
    if (error.name !== 'InvalidModificationError') throw error
  }
}
