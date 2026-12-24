import { mountFocusTracker } from '@neui-tools/focus-tracker'
import { listenForSwipe } from './entry/swipe.js'
import { frameLayout, scrollport } from './frame.js'
import { markPinned } from './timeline.js'
import { contour } from './geometry.js'

/** Optional frame compensation for a document-aligned material layer. */
export { scrollTimeline } from './timeline.js'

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
const markers = ['neui-focus-tracker', 'ls', 'ls-gap']

function install(doc: Document) {
  const win = doc.defaultView!
  const swipe = listenForSwipe(doc)
  const tracker = mountFocusTracker(doc)
  const ripple = installRipple(doc)
  const records = new Map<HTMLElement, ReturnType<typeof observeRidge>>()
  const visible = new Set<HTMLElement>()
  let frame = 0
  let scrolling: Element | null = null
  let release = 0

  function stopScroll() {
    win.clearTimeout(release)
    scrolling?.removeAttribute('data-neui-scrolling')
    scrolling = null
  }
  function scroll() {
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
    flush()
  }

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
      else {
        visible.delete(node)
        markPinned(node, false)
      }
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
  doc.addEventListener('focusin', stopScroll)
  win.addEventListener('resize', schedule)
  flush()
  return () => {
    changes.disconnect()
    intersection.disconnect()
    win.removeEventListener('scroll', scroll, true)
    doc.removeEventListener('focusin', stopScroll)
    stopScroll()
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
      if (!root.height || !root.width) return markPinned(node, false)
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
      // An application may supply a separate DOM support for the visible
      // rectangle. Otherwise the native section itself is the support.
      const separate = node.querySelector(':scope > .neui-contour') !== null
      const inset = separate ? upper + tip : 0
      const height = root.height - inset - (separate ? lower : 0)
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
      return () => {
        // At the minimum height the two ends move together with the section again.
        const clipped = upper + lower
        markPinned(node, separate && root.bottom > 0 && root.top < win.innerHeight &&
          clipped > 0.5 && clipped < root.height - minimum - 0.5)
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
        put('--_neui-upper', tip + radius + 'px')
        put('--_neui-lower', radius + 'px')
        put('--_neui-pad', pad + 'px')
        put('--_neui-top', inset + 'px')
        put('--_neui-bottom', lower + 'px')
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
      markPinned(node, false)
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
