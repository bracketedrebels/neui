import type { LandscapePlugin } from '@neui-tools/landscape'
import { mountFocusTracker } from '@neui-tools/focus-tracker'
import { listenForSwipe } from './entry/swipe.js'
import { contour, visibleRidge } from './geometry.js'

/** Optional frame compensation for a document-aligned material layer. */
export { scrollTimeline } from './timeline.js'

/** Document-scoped swipe handling for native actions. */
export { listenForSwipe }

/**
 * Attach measured gap and focus lamps to current and future fields.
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

/** Sample native sticky controls before the scene reads its CSS values. */
export function stickyRidges(root: HTMLElement): LandscapePlugin {
  return {
    beforeMeasure() {
      const visible = root.querySelectorAll<HTMLElement>('.neui-ridge.ls-sticky:not([data-neui-outside])')
      const writes = Array.from(visible, node => measurements.get(node)?.())
      for (const apply of writes) apply?.()
    },
  }
}

const measurements = new WeakMap<HTMLElement, () => (() => void) | undefined>()
const owners = new WeakMap<Document, { count: number; release: () => void }>()
const selector = '.neui-ridge'
const markers = ['neui-focus-tracker', 'ls', 'ls-gap', 'ls-sticky']

function install(doc: Document) {
  const win = doc.defaultView!
  const swipe = listenForSwipe(doc)
  const tracker = mountFocusTracker(doc)
  const ripple = installRipple(doc)
  const records = new Map<HTMLElement, ReturnType<typeof observeRidge>>()
  const visible = new Set<HTMLElement>()
  let frame = 0

  function flush() {
    // A CSS transition may have advanced since the last ResizeObserver
    // callback. Measure its new perimeter before consuming gap percentages.
    if (frame) win.cancelAnimationFrame(frame)
    frame = 0
    const writes = Array.from(visible, node => records.get(node)?.measure())
    for (const apply of writes) apply?.()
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
        const binding = observeRidge(win, node, schedule)
        records.set(node, binding)
        measurements.set(node, binding.measure)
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
  win.addEventListener('resize', schedule)
  flush()
  return () => {
    changes.disconnect()
    intersection.disconnect()
    win.removeEventListener('resize', schedule)
    win.cancelAnimationFrame(frame)
    for (const record of records.values()) record.dispose()
    tracker.dispose()
    swipe()
    ripple()
    owners.delete(doc)
  }
}

function observeRidge(win: Window & typeof globalThis, node: HTMLElement, schedule: () => void) {
  const trim = win.CSS?.supports('text-box', 'trim-end cap alphabetic')
  const added = markers.filter(marker => !node.classList.contains(marker))
  const previous = new Map<string, string>()
  const put = (key: string, value: string) => {
    const current = node.style.getPropertyValue(key)
    if (current === value) return
    if (!previous.has(key)) previous.set(key, current)
    node.style.setProperty(key, value)
  }
  const size = new win.ResizeObserver(schedule)
  const focus = new win.MutationObserver(schedule)
  focus.observe(node, { attributes: true, attributeFilter: ['style'] })
  let watched: Element[] = []
  let lastHeight = 0
  let lastOffset = 0
  let lastTarget: Element | null = null
  let lastCenter = 0
  return {
    measure() {
      const root = node.getBoundingClientRect()
      const viewport = win.innerHeight
      if (!root.height || !root.width) return
      if (lastHeight && (root.bottom < 0 || root.top > viewport)) return
      const head = node.querySelector<HTMLElement>(':scope > header')
      const caption = head?.querySelector<HTMLElement>('.neui-caption')
      const footer = node.querySelector<HTMLElement>(':scope > footer')
      const next = [node, head, caption, footer].filter((el): el is HTMLElement => !!el)
      if (next.length !== watched.length || next.some((el, i) => watched[i] !== el)) {
        size.disconnect()
        next.forEach(el => size.observe(el))
        watched = next
      }
      const top = head?.getBoundingClientRect()
      const label = caption?.getBoundingClientRect()
      // With text-box trimming the last line ends at its alphabetic baseline.
      // Older engines retain half the leading and a font-dependent descent.
      const type = !trim && caption && win.getComputedStyle(caption)
      const descent = type ? (parseFloat(type.lineHeight) || 1.5 * parseFloat(type.fontSize)) / 2 - parseFloat(type.fontSize) * 0.3 : 0
      const tip = label ? label.height - descent : 0
      const css = win.getComputedStyle(node)
      const px = (name: string) => Number.parseFloat(css.getPropertyValue(name)) || 0
      const radius = px('border-top-right-radius')
      const headHeight = top?.height ?? 0
      const footHeight = footer?.getBoundingClientRect().height ?? 0
      const upper = px('--neui-sticky-top')
      const lower = viewport - px('--neui-sticky-bottom')
      const { start: origin, end, minimum } = visibleRidge({
        top: root.top, height: root.height, upper, lower, radius, header: headHeight, footer: footHeight,
      })
      const height = end - origin
      const clippedTop = origin - root.top
      const clippedBottom = root.top + root.height - end
      const padding = px('--neui-gap-padding')
      const path = contour({
        width: root.width, height, radius,
        actionRadius: px('border-bottom-right-radius'),
        caption: label ? { right: label.right - root.left + padding, drop: padding } : undefined,
      })
      const active = px('--neui-focus-active') > 0
      // A pinned target can move relative to its tracker between two animation callbacks.
      const focused = active ? node.ownerDocument.activeElement : null
      const target = focused && node.contains(focused) ? focused.closest('.neui-focus-trackable') ?? focused : null
      const live = target?.getBoundingClientRect()
      const measured = live?.height ?? px('--neui-focus-height')
      const center = (live?.top ?? (root.top + px('--neui-focus-y'))) - origin + measured / 2
      const band = parseFloat(css.getPropertyValue('--neui-band'))
      // A fixed band can follow the caret. The automatic band already covers the whole editor.
      const fixed = Number.isFinite(band)
      const y = center + (fixed ? px('--neui-caret-y') : 0)
      const span = fixed ? Math.max(0, band) : measured
      const lights = active && path.lights(y, span)
      return () => {
        // A second read of the same scroll frame must not re-enable interpolation.
        if (target !== lastTarget || !target) node.removeAttribute('data-neui-resizing')
        else if (height !== lastHeight || clippedTop !== lastOffset || center !== lastCenter) {
          node.toggleAttribute('data-neui-resizing', true)
        }
        lastTarget = target
        lastCenter = center
        lastOffset = clippedTop
        put('--_neui-head-reserve', Math.max(0, minimum - headHeight) + 'px')
        put('--_neui-foot-reserve', Math.max(0, minimum - footHeight) + 'px')
        put('--_neui-start', Math.min(upper, origin) + 'px')
        put('--_neui-end', (viewport - Math.max(lower, end)) + 'px')
        const clip = (!head && clippedTop > 0) || (!footer && clippedBottom > 0)
        put('--_neui-clip', clip ? 'inset(' + (head ? -tip : clippedTop) + 'px -64px ' +
          (footer ? 0 : clippedBottom) + 'px)' : 'none')
        lastHeight = height
        put('--_neui-tip', tip + 'px')
        put('--ls-gap-at', path.gapAt)
        put('--ls-gap-len', path.gapLength)
        if (lights) {
          put('--ls-lamp-1-at', lights.rightAt)
          put('--ls-lamp-2-at', lights.leftAt)
          put('--ls-lamp-1-len', lights.span)
          put('--ls-lamp-2-len', lights.span)
        }
        // Our own writes do not signal a change of focus.
        focus.takeRecords()
      }
    },
    dispose() {
      measurements.delete(node)
      size.disconnect()
      focus.disconnect()
      node.classList.remove(...added)
      node.removeAttribute('data-neui-outside')
      node.removeAttribute('data-neui-resizing')
      for (const [key, value] of previous) node.style.setProperty(key, value)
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
