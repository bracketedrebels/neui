import { useEffect, useLayoutEffect, useRef, useState } from 'react'

/** Geometry for a uniform list in an existing scroll container. */
export interface VirtualWindowOptions {
  count: number
  /** In CSS pixels. Omit to measure the element attached to `probe`. */
  rowHeight?: number
  /** Extra rows retained on each side. Defaults to six. */
  overscan?: number
  /** Return the full range without installing observers when false. */
  enabled?: boolean
}

/**
 * Measure the visible half-open interval [first, end) in the nearest scrolling ancestor.
 * Keep the full list height in flow and place rows relative to the list's top edge.
 * Attach `list` to that element, and `probe` to a hidden row if its size depends on CSS.
 */
export function useVirtualWindow({ count, rowHeight, overscan = 6, enabled = true }: VirtualWindowOptions) {
  const list = useRef<HTMLDivElement>(null)
  const probe = useRef<HTMLDivElement>(null)
  const [range, setRange] = useState({ first: 0, end: 16 })

  useLayout(() => {
    const host = list.current
    if (!enabled || !host) return
    const container = scrollContainer(host)
    const ruler = probe.current
    let frame = 0

    function measure() {
      frame = 0
      const pitch = rowHeight ?? ruler?.getBoundingClientRect().height
      if (!pitch || pitch <= 0 || !host) return
      const { top, bottom } = viewport(container)
      const origin = host.getBoundingClientRect().top
      const first = Math.min(count, Math.max(0, Math.floor((top - origin) / pitch) - overscan))
      const end = Math.max(first, Math.min(count, Math.ceil((bottom - origin) / pitch) + overscan))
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

/** Bring a target into the unobscured region without moving either sticky edge. */
export function revealRow(target: HTMLElement) {
  const field = target.closest('.neui-ridge')
  const container = scrollContainer(target)
  const bounds = viewport(container)
  const top = Math.max(bounds.top, field?.querySelector('.neui-head')?.getBoundingClientRect().bottom ?? bounds.top)
  const bottom = Math.min(bounds.bottom, field?.querySelector('.neui-foot')?.getBoundingClientRect().top ?? bounds.bottom)
  const rect = (target.closest('.neui-choice') ?? target).getBoundingClientRect()
  const shift = rect.top < top ? rect.top - top : Math.max(0, rect.bottom - bottom)
  if (shift) move(container, shift)
}

/** Rebase a filtered or closing list before its outgoing scroll space disappears. */
export function returnToStart(list: HTMLElement | null) {
  const field = list?.closest<HTMLElement>('.neui-ridge')
  if (!field) return
  const container = scrollContainer(field)
  const shift = field.getBoundingClientRect().top - viewport(container).top - inset(field, 'top')
  if (shift < 0) move(container, shift)
}

/** Follow an explicit disclosure only until it fits or the user takes over scrolling. */
export function followExpansion(list: HTMLElement) {
  const field = list.closest<HTMLElement>('.neui-ridge')
  if (!field) return
  const container = scrollContainer(field)
  const top = inset(field, 'top')
  const bottom = inset(field, 'bottom')
  const follow = () => {
    const bounds = viewport(container)
    const rect = field.getBoundingClientRect()
    // A growing search header can shift the browser's scroll anchor above the first row.
    const delta = Math.min(rect.top - bounds.top - top, Math.max(0, rect.bottom - bounds.bottom + bottom))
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

function inset(field: Element, edge: 'top' | 'bottom') {
  const cap = field.querySelector(edge === 'top' ? '.neui-head' : '.neui-foot')
  return cap ? parseFloat(getComputedStyle(cap)[edge]) || 0 : 0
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
