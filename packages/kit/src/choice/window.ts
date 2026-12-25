import { useEffect, useLayoutEffect, useRef, useState } from 'react'

/** Geometry for a uniform list in an existing scroll container. */
export interface VirtualWindowOptions {
  count: number
  /** In CSS pixels. Omit to measure the element attached to `probe`. */
  rowHeight?: number
  /** Fixed extra rows on each side. By default keep six and at least one viewport ahead of scrolling. */
  overscan?: number
  /** Return the full range without installing observers when false. */
  enabled?: boolean
}

/**
 * Measure the visible half-open interval [first, end) in the nearest scrolling ancestor.
 * Keep the full list height in flow and place rows relative to the list's top edge.
 * Attach `list` to that element, and `probe` to a hidden row if its size depends on CSS.
 */
export function useVirtualWindow<List extends HTMLElement = HTMLDivElement, Probe extends HTMLElement = HTMLDivElement>({ count, rowHeight, overscan, enabled = true }: VirtualWindowOptions) {
  const list = useRef<List>(null)
  const probe = useRef<Probe>(null)
  const [range, setRange] = useState({ first: 0, end: 16 })

  useLayout(() => {
    const host = list.current
    if (!enabled || !host) return
    const container = scrollContainer(host)
    const ruler = probe.current
    const buffer = overscan ?? 6
    let previousOffset: number | undefined
    let direction = 0
    let frame = 0

    function measure() {
      frame = 0
      const pitch = rowHeight ?? ruler?.getBoundingClientRect().height
      if (!pitch || pitch <= 0 || !host) return
      const { top, bottom } = viewport(container)
      const origin = host.getBoundingClientRect().top
      // Following an opening field moves its first row around *inside* the
      // viewport. Keep a single screen ready until we actually scroll past it.
      const start = overscan === undefined && origin < bottom ? Math.min(origin, top) : origin
      const offset = top - start
      // A fling can move past several rows before the next React commit.
      // Retain the leading buffer across resize callbacks at the same offset.
      if (offset <= 0) direction = 0
      else if (previousOffset !== undefined && offset !== previousOffset) direction = Math.sign(offset - previousOffset)
      previousOffset = offset
      const ahead = overscan ?? Math.max(buffer, Math.ceil((bottom - top) / pitch))
      const first = Math.min(count, Math.max(0, Math.floor(offset / pitch) - (direction < 0 ? ahead : buffer)))
      const visibleEnd = Math.ceil((bottom - start) / pitch)
      const end = Math.max(first, Math.min(count, visibleEnd + (direction > 0 ? ahead : buffer)))
      setRange(previous => previous.first === first && previous.end === end ? previous : { first, end })
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure) }

    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
    observer?.observe(host)
    if (ruler) observer?.observe(ruler)
    if (container) observer?.observe(container)
    observer?.observe(document.body)
    window.addEventListener('scroll', schedule, { passive: true, capture: true })
    window.addEventListener('resize', schedule)
    window.visualViewport?.addEventListener('resize', schedule)
    return () => {
      observer?.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
      window.visualViewport?.removeEventListener('resize', schedule)
    }
  }, [count, enabled, rowHeight, overscan])

  return {
    list,
    probe,
    range: enabled ? { first: Math.min(count, range.first), end: Math.min(count, range.end) } : { first: 0, end: count },
  }
}

/** Internal layout effect with an SSR-safe fallback. */
export const useLayout = typeof document === 'undefined' ? useEffect : useLayoutEffect

/** Bring a row into its native viewport. */
export function revealRow(target: HTMLElement) {
  const container = scrollContainer(target)
  let { top, bottom } = viewport(container)
  const field = target.closest('.neui-ridge.ls-sticky')
  if (field) {
    const head = field.querySelector(':scope > header')?.getBoundingClientRect()
    const foot = field.querySelector(':scope > footer')?.getBoundingClientRect()
    if (head) top = Math.max(top, head.bottom)
    if (foot) bottom = Math.min(bottom, foot.top)
  }
  const rect = (target.closest('.neui-choice') ?? target).getBoundingClientRect()
  const shift = rect.top < top ? rect.top - top : Math.max(0, rect.bottom - bottom)
  if (shift) move(container, shift)
}

/** Rebase a filtered or closing list before its outgoing scroll space disappears. */
export function returnToStart(list: HTMLElement | null) {
  const field = list?.closest<HTMLElement>('.neui-ridge')
  if (!field) return
  const container = scrollContainer(field)
  const shift = fieldTop(field) - viewport(container).top
  if (shift < 0) move(container, shift)
}

/** Follow an explicit disclosure only until it fits or the user takes over scrolling. */
export function followExpansion(list: HTMLElement) {
  const field = list.closest<HTMLElement>('.neui-ridge')
  if (!field) return
  const container = scrollContainer(field)
  const follow = () => {
    const bounds = viewport(container)
    const rect = field.getBoundingClientRect()
    // A growing search header can shift the browser's scroll anchor above the first row.
    const delta = Math.min(fieldTop(field) - bounds.top, Math.max(0, rect.bottom - bounds.bottom))
    if (Math.abs(delta) >= 0.5) move(container, delta)
  }
  follow()
  if (typeof ResizeObserver === 'undefined') return
  const motions = field.getAnimations?.({ subtree: true }).filter(motion =>
    'transitionProperty' in motion && ['height', 'max-height', 'grid-template-rows'].includes(String(motion.transitionProperty)))
  if (!motions?.length) return

  const controller = new AbortController()
  const observer = new ResizeObserver(follow)
  observer.observe(field)
  const stop = () => { observer.disconnect(); controller.abort() }
  for (const type of ['pointerdown', 'touchmove', 'wheel', 'keydown', 'input']) {
    window.addEventListener(type, stop, { signal: controller.signal, passive: true, capture: true })
  }
  void Promise.allSettled(motions.map(motion => motion.finished)).then(() => {
    if (!controller.signal.aborted) { follow(); stop() }
  })
  return stop
}

function fieldTop(field: HTMLElement) {
  const header = field.querySelector(':scope > header')
  if (header && field.classList.contains('ls-sticky')) {
    // The pinned header stays put even thousands of pixels into the list.
    const inset = parseFloat(getComputedStyle(header).top) || 0
    return field.getBoundingClientRect().top - Math.max(0, inset - (window.visualViewport?.offsetTop ?? 0))
  }
  return (header ?? field).getBoundingClientRect().top
}

function scrollContainer(host: Element) {
  for (let parent = host.parentElement; parent && parent !== document.scrollingElement; parent = parent.parentElement) {
    if (/^(auto|scroll|overlay)$/.test(getComputedStyle(parent).overflowY)) return parent
  }
  return null
}

function viewport(container: HTMLElement | null) {
  const visual = window.visualViewport
  const top = visual?.offsetTop ?? 0
  const bottom = top + (visual?.height ?? window.innerHeight)
  if (!container) return { top, bottom }
  const start = container.getBoundingClientRect().top + container.clientTop
  return { top: Math.max(top, start), bottom: Math.min(bottom, start + container.clientHeight) }
}

function move(container: HTMLElement | null, delta: number) {
  const target = container ?? document.scrollingElement
  if (target) target.scrollTop += delta
}
