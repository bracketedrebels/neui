import { mountFocusTracker } from '@neui-tools/focus-tracker'
import { listenForSwipe } from './entry/swipe.js'
import { frameLayout, lightTravel, scrollport } from './frame.js'
import { contour } from './geometry.js'

/** Document-scoped swipe handling for native actions. */
export { listenForSwipe }

/**
 * Attach native sticky edges, measured gap and focus lamps to current and future fields.
 * One Landscape scene can serve the entire page. Its lifetime belongs to the calling application.
 */
export function mountKit(doc: Document = document) {
  const existing = owners.get(doc)
  const entry = existing ?? { count: 0, release: install(doc) }
  owners.set(doc, entry)
  entry.count++
  let disposed = false
  return () => {
    if (disposed) return
    disposed = true
    if (--entry.count === 0) {
      entry.release()
      owners.delete(doc)
    }
  }
}

const owners = new WeakMap<Document, { count: number; release: () => void }>()
const selector = '.neui-ridge'
const markers = ['neui-focus-tracker', 'ls', 'ls-gap', 'ls-freeze']

function install(doc: Document) {
  const win = doc.defaultView!
  const swipe = listenForSwipe(doc)
  const tracker = mountFocusTracker(doc)
  const ripple = installRipple(doc)
  const motion = lightMotion(win, doc)
  const records = new Map<HTMLElement, ReturnType<typeof observeRidge>>()
  const visible = new Set<HTMLElement>()
  let frame = 0
  let pageY = win.scrollY
  let scrolling: Element | null = null
  let release = 0

  function stopScroll() {
    win.clearTimeout(release)
    scrolling?.removeAttribute('data-neui-scrolling')
    scrolling = null
  }
  function scroll() {
    // Scroll events run before animation callbacks. A scene may already have
    // requested its frame, even when it mounted after the field bindings.
    pageY = win.scrollY
    const active = doc.activeElement?.closest(selector) ?? null
    if (active !== scrolling) {
      stopScroll()
      scrolling = active
      active?.setAttribute('data-neui-scrolling', '')
    }
    if (scrolling) {
      win.clearTimeout(release)
      release = win.setTimeout(stopScroll, 100)
    }
    return flush()
  }

  function beforeMeasure(event: Event) {
    // A scrollTo in an earlier animation callback updates the DOM immediately,
    // but its scroll event won't run until the next rendering opportunity.
    const travel = win.scrollY !== pageY ? scroll() : flush()
    // A scroll timeline is a running animation. When the scene watches the
    // overlay itself, only run it during a gesture so the scene can go idle.
    if (event.target instanceof win.Node) motion.update(travel, event.target, !!scrolling)
  }

  function flush() {
    // A CSS transition may have advanced since the last ResizeObserver
    // callback. Measure its new perimeter before consuming gap percentages.
    if (frame) win.cancelAnimationFrame(frame)
    frame = 0
    const writes = Array.from(visible, node => records.get(node)?.measure())
    let travel: ReturnType<typeof lightTravel> = null
    for (const apply of writes) travel = apply?.() ?? travel
    return travel
  }
  function schedule() {
    if (!frame) frame = win.requestAnimationFrame(flush)
  }
  const intersection = new win.IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      const node = target as HTMLElement
      if (!records.has(node)) continue
      if (isIntersecting) visible.add(node)
      else visible.delete(node)
      node.toggleAttribute('data-neui-outside', !isIntersecting)
    }
    schedule()
  }, { rootMargin: '100% 0px' })

  function sync(node: HTMLElement) {
    const record = records.get(node)
    if (node.matches(selector) && doc.contains(node)) {
      if (!record) {
        records.set(node, observeRidge(win, node, schedule))
        visible.add(node)
        intersection.observe(node)
      }
      if (!markers.every(marker => node.classList.contains(marker))) {
        node.classList.add(...markers)
        // React autoFocus can fire before this observer sees the new section.
        if (node.matches(':focus-within')) tracker.refresh()
      }
    } else if (record) {
      intersection.unobserve(node)
      visible.delete(node)
      records.delete(node)
      record.dispose()
    }
  }
  function scan(node: Node) {
    if (!(node instanceof win.HTMLElement)) return
    if (node.matches(selector) || records.has(node)) sync(node)
    node.querySelectorAll<HTMLElement>(selector).forEach(sync)
  }
  scan(doc.documentElement)
  const changes = new win.MutationObserver(mutations => {
    for (const change of mutations) {
      if (change.type === 'attributes') {
        if (change.target instanceof win.HTMLElement) sync(change.target)
      } else {
        change.addedNodes.forEach(scan)
        change.removedNodes.forEach(scan)
      }
    }
    schedule()
  })
  changes.observe(doc.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'data-theme'] })
  win.addEventListener('scroll', scroll, { capture: true, passive: true })
  doc.addEventListener('landscape:beforemeasure', beforeMeasure, true)
  doc.addEventListener('focusin', stopScroll)
  win.addEventListener('resize', schedule)
  flush()
  return () => {
    changes.disconnect()
    intersection.disconnect()
    win.removeEventListener('scroll', scroll, true)
    doc.removeEventListener('landscape:beforemeasure', beforeMeasure, true)
    doc.removeEventListener('focusin', stopScroll)
    stopScroll()
    win.removeEventListener('resize', schedule)
    win.cancelAnimationFrame(frame)
    for (const record of records.values()) record.dispose()
    tracker.dispose()
    swipe()
    ripple()
    motion.dispose()
    owners.delete(doc)
  }
}

function observeRidge(win: Window & typeof globalThis, node: HTMLElement, schedule: () => void) {
  const trim = win.CSS?.supports('text-box', 'trim-end cap alphabetic')
  let port = scrollport(node)
  const added = markers.filter(marker => !node.classList.contains(marker))
  const previous = new Map<string, string>()
  const put = (key: string, value: string) => {
    const current = node.style.getPropertyValue(key)
    if (current === value) return
    if (!previous.has(key)) previous.set(key, current)
    node.style.setProperty(key, value)
  }
  const size = new win.ResizeObserver(() => {
    port = scrollport(node)
    schedule()
  })
  const focus = new win.MutationObserver(schedule)
  focus.observe(node, { attributes: true, attributeFilter: ['style'] })
  let watched: Element[] = []
  let lastHeight = 0
  return {
    measure() {
      const head = node.querySelector<HTMLElement>(':scope > header')
      const foot = node.querySelector<HTMLElement>(':scope > footer')
      const caption = head?.querySelector<HTMLElement>('.neui-caption')
      const next = [node, head, foot, caption, port].filter((el): el is HTMLElement => !!el)
      if (next.length !== watched.length || next.some((el, i) => watched[i] !== el)) {
        size.disconnect()
        next.forEach(el => size.observe(el))
        watched = next
      }
      const root = node.getBoundingClientRect()
      if (!root.height || !root.width) return
      const top = head?.getBoundingClientRect()
      const bottom = foot?.getBoundingClientRect()
      const label = caption?.getBoundingClientRect()
      // With text-box trimming the last line ends at its alphabetic baseline.
      // Older engines retain half the leading and a font-dependent descent.
      const type = !trim && caption && win.getComputedStyle(caption)
      const descent = type ? (parseFloat(type.lineHeight) || 1.5 * parseFloat(type.fontSize)) / 2 - parseFloat(type.fontSize) * 0.3 : 0
      const tip = label && top ? label.bottom - top.top - descent : 0
      const css = win.getComputedStyle(node)
      const px = (name: string) => Number.parseFloat(css.getPropertyValue(name)) || 0
      const radius = Math.max(0, Math.min(px('border-top-right-radius'), root.width / 2, (root.height - tip) / 2))
      const header = top?.height ?? radius
      const footer = bottom?.height ?? radius
      const style = port && win.getComputedStyle(port)
      const above = style ? parseFloat(style.paddingTop) : 0
      const below = style ? parseFloat(style.paddingBottom) : 0
      // Missing controls have CSS caps only. Project those edges into the
      // lamp contour without introducing a measuring element into the section.
      const bounds = port?.getBoundingClientRect()
      const start = bounds && port ? bounds.top + port.clientTop + above : 0
      const end = bounds && port ? bounds.top + port.clientTop + port.clientHeight - below : win.innerHeight
      const { minimum, upper, lower } = frameLayout({
        height: root.height, header, footer, tip, radius,
        start: (top?.top ?? start + px('--neui-pin-top')) - root.top,
        end: root.bottom - (bottom?.bottom ?? end - px('--neui-pin-bottom')),
      })
      const pad = Math.max(4, Math.ceil(px('--ls-width') / 2 + Math.max(2, px('--ls-bevel')) + 1))
      const inset = upper + tip
      const height = root.height - inset - lower
      if (height <= 0) return
      const padding = px('--neui-gap-padding')
      const path = contour({
        width: root.width, height, radius,
        actionRadius: px('border-bottom-right-radius'),
        caption: label ? { right: label.right - root.left + padding, drop: padding } : undefined,
      })
      const active = px('--neui-focus-active') > 0
      // The tracker's local coordinates for a sticky control are updated in
      // its own animation callback. Project pinned controls from this read pass.
      const nearest = active && node.ownerDocument.activeElement?.closest('.neui-focus-trackable')
      const target = nearest && nearest.closest(selector) === node ? nearest : null
      const pinned = target && (head?.contains(target) || foot?.contains(target)) && target.getBoundingClientRect()
      const measured = pinned ? pinned.height : px('--neui-focus-height')
      const center = (pinned ? pinned.top - root.top : px('--neui-focus-y')) + measured / 2
      const band = parseFloat(css.getPropertyValue('--neui-band'))
      // A fixed band can follow the caret. The automatic band already covers the whole editor.
      const fixed = Number.isFinite(band)
      const y = center - inset + (fixed ? px('--neui-caret-y') : 0)
      const span = fixed ? Math.max(0, band) : measured
      const lights = active && path.lights(y, span)
      const moving = !!target && !pinned && root.height > minimum
      const travel = moving ? lightTravel({
        y, half: span / 2, height, radius,
        above: root.top - start - px('--neui-pin-top'),
        below: end - px('--neui-pin-bottom') - root.bottom,
      }) : null
      return () => {
        // Pinned controls follow a changing perimeter during disclosure, but
        // moving focus to the very same controls at rest should still ease.
        node.toggleAttribute('data-neui-resizing', !!pinned && height !== lastHeight)
        lastHeight = height
        put('--_neui-scroll-padding-top', above + 'px')
        put('--_neui-scroll-padding-bottom', below + 'px')
        put('--neui-head-size', header + 'px')
        put('--neui-foot-size', footer + 'px')
        put('--_neui-before', minimum - footer + 'px')
        put('--_neui-after', minimum - header + 'px')
        put('--_neui-tip', tip + 'px')
        // The sticky travel changes with a growing header. The corner textures do not.
        put('--_neui-upper', tip + radius + 'px')
        put('--_neui-lower', radius + 'px')
        put('--_neui-pad', pad + 'px')
        put('--ls-inset-top', inset + 'px')
        put('--ls-inset-bottom', lower + 'px')
        put('--ls-gap-at', path.gapAt)
        put('--ls-gap-len', path.gapLength)
        // A scrolling row can move past a stationary curve between paints.
        // Never translate a curved image with that row. Sticky controls still
        // carry their own light as their end moves with the page or toolbar.
        put('--_neui-anchor', moving && !travel ? 'none' : '--ls-focus')
        if (lights) {
          put('--ls-lamp-1-at', lights.rightAt)
          put('--ls-lamp-2-at', lights.leftAt)
          put('--ls-lamp-1-len', lights.span)
          put('--ls-lamp-2-len', lights.span)
        }
        // Our own writes do not signal a change of focus.
        focus.takeRecords()
        return port ? null : travel
      }
    },
    dispose() {
      size.disconnect()
      focus.disconnect()
      node.classList.remove(...added)
      node.removeAttribute('data-neui-outside')
      node.removeAttribute('data-neui-resizing')
      for (const [key, value] of previous) node.style.setProperty(key, value)
    },
  }
}

// Supply the current scroll sample and the two tangents to the Kit stylesheet.
// Only the single automatic focus layer can move independently of the scene.
function lightMotion(win: Window & typeof globalThis, doc: Document) {
  const supported = win.CSS?.supports('animation-timeline', 'scroll(root y)') &&
    win.CSS.supports('animation-range', '0px 1px') && win.CSS.supports('position-anchor', '--ls-focus')
  let layer: HTMLElement | null = null
  let idle = false
  let release = 0
  // When the scene covers the document, prime the timeline before the first
  // scroll event. A tap without a scroll must also let the renderer go idle.
  function prepare() {
    if (!layer || !idle) return
    win.clearTimeout(release)
    release = win.setTimeout(() => {
      release = 0
      sync()
    }, 300)
    sync()
  }
  const options = { capture: true, passive: true }
  win.addEventListener('pointerdown', prepare, options)
  win.addEventListener('wheel', prepare, options)
  // The scene can attach or release its anchor after beforemeasure, even on
  // the last paint of a focus change. Only enable travel while it is attached.
  const anchor = new win.MutationObserver(sync)
  function sync() {
    const enabled = !idle || !!release
    layer?.toggleAttribute('data-neui-light-travel', enabled && layer.style.getPropertyValue('position-anchor') === '--ls-focus')
  }
  function clear() {
    if (!layer) return
    win.clearTimeout(release)
    release = 0
    anchor.disconnect()
    layer.removeAttribute('data-neui-light-travel')
    for (const name of ['scroll', 'up', 'down']) layer.style.removeProperty('--_neui-light-' + name)
    layer = null
  }
  return {
    dispose() {
      win.removeEventListener('pointerdown', prepare, true)
      win.removeEventListener('wheel', prepare, true)
      clear()
    },
    update(travel: ReturnType<typeof lightTravel>, root: Node, scrolling: boolean) {
      if (!supported || !travel || !root.contains(doc.activeElement)) return clear()
      const layers = doc.querySelectorAll<HTMLElement>('body > canvas[data-neui-landscape-auto]')
      const next = layers.length === 1 && layers[0]
      if (!next) return clear()
      if (layer !== next) {
        clear()
        layer = next
        anchor.observe(layer, { attributes: true, attributeFilter: ['style'] })
      }
      idle = !scrolling && root.contains(next)
      sync()
      for (const [key, value] of Object.entries({ scroll: win.scrollY, up: travel.up, down: travel.down })) {
        const name = '--_neui-light-' + key
        const length = value + 'px'
        if (layer.style.getPropertyValue(name) !== length) layer.style.setProperty(name, length)
      }
    },
  }
}

function installRipple(doc: Document) {
  const win = doc.defaultView!
  // Engines that ignore pseudoElement would animate the entire control.
  if (!win.KeyframeEffect || !('pseudoElement' in win.KeyframeEffect.prototype)) return () => {}
  const controller = new win.AbortController()
  const options = { signal: controller.signal, capture: true }
  const motion = win.matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)')
  const waves = new Map<number | string, { node: HTMLElement; animation: Animation }>()
  const timing = { pseudoElement: '::after', easing: 'ease-out' }
  const held = { scale: 1, opacity: 1 }

  function cancel(id: number | string) {
    const wave = waves.get(id)
    if (!wave) return
    waves.delete(id)
    wave.animation.cancel()
  }
  function clear() {
    for (const id of waves.keys()) cancel(id)
  }
  function start(event: PointerEvent | KeyboardEvent) {
    const node = event.target instanceof win.Element && event.target.closest<HTMLElement>('.neui-ripple')
    if (!node || motion.matches || node.closest(':disabled, [inert], [aria-disabled=true]') || node.matches(':has(:disabled)')) return
    const keyboard = 'key' in event
    const id = keyboard ? event.key : event.pointerId
    for (const [key, wave] of waves) if (key === id || wave.node === node) cancel(key)
    if (keyboard) {
      node.style.removeProperty('--neui-wave-x')
      node.style.removeProperty('--neui-wave-y')
    } else {
      const rect = node.getBoundingClientRect()
      node.style.setProperty('--neui-wave-x', event.clientX - rect.left + 'px')
      node.style.setProperty('--neui-wave-y', event.clientY - rect.top + 'px')
    }
    const animation = node.animate([{ scale: .26, opacity: 0 }, held],
      { ...timing, duration: 180, fill: 'forwards' })
    waves.set(id, { node, animation })
  }
  function release(id: number | string) {
    const wave = waves.get(id)
    if (!wave) return
    const spread = () => {
      if (waves.get(id) !== wave) return
      wave.animation.cancel()
      wave.animation = wave.node.animate([held, { scale: 1.8, opacity: 0 }],
        { ...timing, duration: 480 })
      wave.animation.onfinish = () => { if (waves.get(id) === wave) waves.delete(id) }
    }
    // Even a quick tap reaches the same depth as a sustained press.
    if (wave.animation.playState === 'finished') spread()
    else wave.animation.onfinish = spread
  }

  doc.addEventListener('pointerdown', e => { if (e.button === 0) start(e) }, options)
  doc.addEventListener('keydown', e => { if (!e.repeat && [' ', 'Enter'].includes(e.key)) start(e) }, options)
  doc.addEventListener('pointerup', e => release(e.pointerId), options)
  doc.addEventListener('keyup', e => release(e.key), options)
  doc.addEventListener('pointercancel', e => cancel(e.pointerId), options)
  win.addEventListener('blur', clear, { signal: controller.signal })
  motion.addEventListener('change', clear, options)
  return () => {
    controller.abort()
    clear()
  }
}
