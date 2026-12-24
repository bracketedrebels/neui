import { mountFocusTracker } from '@neui-tools/focus-tracker'
import { listenForSwipe } from './entry/swipe.js'
import { frameParts, scrollport } from './frame.js'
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
const markers = ['neui-focus-tracker', 'ls', 'ls-gap']

function install(doc: Document) {
  const win = doc.defaultView!
  const swipe = listenForSwipe(doc)
  const tracker = mountFocusTracker(doc)
  const ripple = installRipple(doc)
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
    if (frame) win.cancelAnimationFrame(frame)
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

  function beforeMeasure() {
    // A scrollTo in an earlier animation callback updates the DOM immediately,
    // but its scroll event won't run until the next rendering opportunity.
    if (win.scrollY !== pageY) scroll()
  }

  function flush() {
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
    owners.delete(doc)
  }
}

function observeRidge(win: Window & typeof globalThis, node: HTMLElement, schedule: () => void) {
  const parts = frameParts(node)
  let port = scrollport(node)
  let portSize = '100dvh'
  const added = markers.filter(marker => !node.classList.contains(marker))
  const previous = new Map<string, string>()
  const put = (key: string, value: string) => {
    const current = node.style.getPropertyValue(key)
    if (current === value) return
    if (!previous.has(key)) previous.set(key, current)
    node.style.setProperty(key, value)
  }
  const size = new win.ResizeObserver(entries => {
    const next = scrollport(node)
    if (next !== port) {
      port = next
      portSize = '100dvh'
    }
    // Sticky offsets in a nested scroller are relative to its content box.
    // clientHeight includes both paddings and would extend the sides too far.
    const viewport = entries.find(entry => entry.target === port)
    if (viewport) portSize = viewport.contentRect.height + 'px'
    schedule()
  })
  const focus = new win.MutationObserver(schedule)
  focus.observe(node, { attributes: true, attributeFilter: ['style'] })
  let watched: Element[] = []
  const clipped = new Set<HTMLElement>()
  function resetChild(el: HTMLElement) {
    el.style.removeProperty('--_neui-child-top')
    el.style.removeProperty('--_neui-child-bottom')
    clipped.delete(el)
  }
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
      const header = top?.height ?? 0
      const footer = bottom?.height ?? 0
      const tip = (label?.height ?? 0) / 2
      const css = win.getComputedStyle(node)
      const px = (name: string) => Number.parseFloat(css.getPropertyValue(name)) || 0
      const radius = Math.max(0, Math.min(px('border-top-left-radius'), root.width / 2, (root.height - tip) / 2))
      // Allow the corners to meet without crossing as the field leaves the
      // scrollport. Both sticky constraints have exactly the same travel.
      const minimum = head && foot ? Math.max(header + footer, tip + 2 * radius) : header + footer
      const joint = Math.max(tip + radius, Math.min(header, minimum - radius))
      const pad = Math.max(4, Math.ceil(px('--ls-width') / 2 + Math.max(2, px('--ls-bevel')) + 1))
      const room = Math.max(0, root.height - minimum)
      const upper = Math.min(room, Math.max(0, (top?.top ?? root.top) - root.top))
      const lower = Math.min(room - upper, Math.max(0, root.bottom - (bottom?.bottom ?? root.bottom)))
      // A single fieldset uses the section's clip distances directly. For bare rows
      // the same two clipping planes must be expressed in each row's local box.
      const body = node.children.length > Number(!!head) + Number(!!foot) + Number(parts.rails.parentElement === node) + 1
        ? [...node.children].filter((el): el is HTMLElement => el instanceof win.HTMLElement && el !== head && el !== foot && el !== parts.rails)
        : []
      const cuts = new Map(body.map(el => {
        const rect = el.getBoundingClientRect()
        const a = Math.min(rect.height, Math.max(0, root.top + upper + header - rect.top))
        const b = Math.min(rect.height, Math.max(0, rect.bottom - root.bottom + lower + footer))
        return [el, [a + 'px', b + 'px']]
      }))
      const inset = upper + tip
      const height = root.height - inset - lower
      if (height <= 0) return
      const padding = px('--neui-gap-padding')
      const path = contour({
        width: root.width, height, radius,
        labelStart: label ? label.left - root.left - padding : 0,
        labelWidth: label ? label.width + padding * 2 : 0,
      })
      const active = px('--neui-focus-active') > 0
      // The tracker's local coordinates for a sticky control are updated in
      // its own animation callback. Project pinned controls from this read pass.
      const target = active && node.ownerDocument.activeElement?.closest('.neui-focus-trackable')
      const pinned = target && (head?.contains(target) || foot?.contains(target)) && target.getBoundingClientRect()
      const center = pinned ? pinned.top - root.top + pinned.height / 2 : px('--neui-focus-y') + px('--neui-focus-height') / 2
      const lights = active && path.lights(center + px('--neui-caret-y') - inset, px('--neui-band'))
      return () => {
        for (const el of clipped) if (!cuts.has(el)) resetChild(el)
        for (const [el, [a, b]] of cuts) {
          clipped.add(el)
          if (el.style.getPropertyValue('--_neui-child-top') !== a) el.style.setProperty('--_neui-child-top', a)
          if (el.style.getPropertyValue('--_neui-child-bottom') !== b) el.style.setProperty('--_neui-child-bottom', b)
        }
        put('--neui-head-size', header + 'px')
        put('--neui-foot-size', footer + 'px')
        put('--_neui-before', minimum - footer + 'px')
        put('--_neui-after', minimum - header + 'px')
        put('--_neui-tip', tip + 'px')
        put('--_neui-upper', joint + 'px')
        put('--_neui-lower', minimum - joint + 'px')
        put('--_neui-pad', pad + 'px')
        put('--_neui-port', portSize)
        if (head && foot) parts.attach(head, foot, joint - tip, minimum - joint, pad)
        else parts.remove()
        put('--neui-clip-top', upper + 'px')
        put('--neui-clip-bottom', lower + 'px')
        put('--ls-inset-top', inset + 'px')
        put('--ls-inset-bottom', lower + 'px')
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
      size.disconnect()
      focus.disconnect()
      parts.remove()
      for (const el of clipped) resetChild(el)
      node.classList.remove(...added)
      node.removeAttribute('data-neui-outside')
      for (const [key, value] of previous) node.style.setProperty(key, value)
    },
  }
}

function installRipple(doc: Document) {
  const win = doc.defaultView!
  const controller = new win.AbortController()
  const options = { signal: controller.signal, capture: true }
  const waves = new Map<number, Animation>()
  function start(event: PointerEvent | KeyboardEvent) {
    const node = event.target instanceof win.Element && event.target.closest<HTMLElement>('.neui-ripple')
    if (!node || node.matches(':disabled, [inert] *, :has(:disabled)') ||
      win.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const rect = node.getBoundingClientRect()
    const keyboard = 'key' in event
    const id = keyboard ? -1 : event.pointerId
    node.style.setProperty('--neui-wave-x', (keyboard ? rect.width / 2 : event.clientX - rect.left) + 'px')
    node.style.setProperty('--neui-wave-y', (keyboard ? rect.height / 2 : event.clientY - rect.top) + 'px')
    waves.get(id)?.cancel()
    const wave = node.animate([{ '--neui-wave-progress': 0 }, { '--neui-wave-progress': 1 }],
      { duration: 540, easing: 'ease-out' })
    waves.set(id, wave)
    const done = () => { if (waves.get(id) === wave) waves.delete(id) }
    wave.onfinish = wave.oncancel = done
  }
  doc.addEventListener('pointerdown', e => { if (e.button === 0) start(e) }, options)
  doc.addEventListener('keydown', e => { if (!e.repeat && [' ', 'Enter'].includes(e.key)) start(e) }, options)
  doc.addEventListener('pointercancel', e => waves.get(e.pointerId)?.cancel(), options)
  return () => {
    controller.abort()
    for (const wave of waves.values()) wave.cancel()
  }
}
