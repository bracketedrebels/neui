import { useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, MutableRefObject, RefObject } from 'react'
import { calendarLabels } from './labels.js'
import { calendarValue } from '@neui-tools/kit'
import type { CalendarPart, CalendarRangeContext } from '@neui-tools/kit'
import { useCalendarGrid } from '@neui-tools/kit'
import type { useCalendar } from '@neui-tools/kit'
import { useCalendarDrag } from '@neui-tools/kit'

/** Keep selection and focus on a single page while adjacent pages scroll into place. */
export function CalendarPanel({ calendar, panelRef, range }: {
  calendar: Calendar; panelRef: RefObject<HTMLDivElement>; range?: CalendarRangeContext
}) {
  const focusNext = useRef(false)
  const viewport = useRef<HTMLDivElement>(null)
  // The outer grid handles entry/exit. Inner pages also change height when switching level.
  useLayoutEffect(() => {
    const content = panelRef.current, box = viewport.current
    if (!content || !box || typeof ResizeObserver === 'undefined') return
    const size = () => { box.style.height = content.offsetHeight + 'px' }
    size()
    const observer = new ResizeObserver(size)
    observer.observe(content)
    return () => observer.disconnect()
  }, [panelRef])
  return <div ref={viewport} className="neui-date-viewport">
    <div className="neui-date-stack" ref={panelRef}>
      {levels.map(part => <CalendarScreen key={part} part={part} range={range} calendar={calendar} focusNext={focusNext} />)}
    </div>
  </div>
}

type Calendar = ReturnType<typeof useCalendar>
const levels = ['year', 'month', 'day'] as const
const layout = { day: 'neui-calendar-days', month: 'neui-calendar-months', year: 'neui-calendar-years' }

function CalendarScreen({ calendar, part, focusNext, range }: {
  calendar: Calendar; part: CalendarPart; focusNext: MutableRefObject<boolean>; range?: CalendarRangeContext
}) {
  const { view, page: changePage } = calendar
  const labels = calendarLabels(calendar.locale.code)
  const { current, pages, canBack, canForward } = useCalendarGrid({ ...calendar, part, range })
  const active = part === calendar.part && calendar.isOpen
  const strip = useRef<HTMLDivElement>(null)
  const drag = useCalendarDrag()
  const screen = useRef<HTMLElement | null>(null)
  const gridFocus = useRef(false)
  const [cursor, setCursor] = useState<number | null>(null)
  const chosen = current.cells.find(cell => cell.selected)
  const boundary = range?.draft[range.endpoint === 'start' ? 'end' : 'start']
  const otherDay = part === 'day' && boundary && Number(boundary.year) === view.getFullYear() &&
    Number(boundary.month) === view.getMonth() + 1 ? Number(boundary.day) : undefined
  const fallback = chosen?.value ?? otherDay ?? (part === 'year' ? view.getFullYear() : part === 'month' ? view.getMonth() + 1 : 1)
  const available = current.cells.filter(cell => !cell.disabled)
  const preferred = available.find(cell => cell.value === fallback)?.value ?? available[0]?.value
  const focusValue = cursor !== null && available.some(cell => cell.value === cursor) ? cursor : preferred
  const pageKey = part + current.pageIndex + (range?.endpoint ?? '')

  useLayoutEffect(() => {
    if (!active) return
    setCursor(null)
    if (focusNext.current || gridFocus.current) {
      screen.current?.querySelector<HTMLButtonElement>('[data-current="true"] [data-value="' + preferred + '"]')?.focus({ preventScroll: true })
      focusNext.current = false
      gridFocus.current = false
    }
  }, [active, pageKey])

  // Keep the arriving grid mounted throughout the gesture. Recenter the three-page
  // window only after native snapping finishes, including on trackpads and touch.
  useLayoutEffect(() => {
    const track = strip.current
    if (!active || !track) return
    const currentPage = track.querySelector<HTMLElement>('[data-current="true"]')
    if (!currentPage) return
    let width = track.clientWidth
    let pending: ReturnType<typeof setTimeout> | undefined
    let committed = false
    const align = () => { track.scrollLeft = currentPage.offsetLeft }
    const settle = () => {
      if (committed || !track.clientWidth || track.hasAttribute('data-dragging')) return
      const delta = track.scrollLeft - currentPage.offsetLeft
      const direction = delta < 0 ? -1 : 1
      const neighbor = direction < 0 ? currentPage.previousElementSibling : currentPage.nextElementSibling
      if (!(neighbor instanceof HTMLElement) || Math.abs(delta) < track.clientWidth / 2 ||
          Math.abs(track.scrollLeft - neighbor.offsetLeft) > 1) return
      committed = true
      gridFocus.current ||= currentPage.contains(document.activeElement)
      changePage(direction)
    }
    const afterScroll = () => {
      clearTimeout(pending)
      pending = setTimeout(settle, 120)
    }
    align()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
      if (width === track.clientWidth) return
      width = track.clientWidth
      align()
    }) : undefined
    observer?.observe(track)
    track.addEventListener('scrollend', settle)
    if (!('onscrollend' in window)) track.addEventListener('scroll', afterScroll, { passive: true })
    return () => {
      observer?.disconnect()
      clearTimeout(pending)
      track.removeEventListener('scrollend', settle)
      track.removeEventListener('scroll', afterScroll)
    }
  }, [active, current.pageIndex, range?.endpoint, changePage])

  function turn(direction: -1 | 1) {
    if (direction < 0 ? !canBack : !canForward) return
    const track = strip.current
    const target = track?.children[pages.indexOf(current) + direction] as HTMLElement | undefined
    if (target && track?.clientWidth) {
      track.scrollTo({ left: target.offsetLeft, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    } else calendar.page(direction)
  }
  function keys(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const end = current.cells.length - 1
    const next: Record<string, number> = {
      ArrowRight: index + 1, ArrowLeft: index - 1, ArrowUp: index - current.columns,
      ArrowDown: index + current.columns, Home: 0, End: end,
    }
    if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault()
      if (event.key === 'PageUp' ? !canBack : !canForward) return
      gridFocus.current = true
      turn(event.key === 'PageUp' ? -1 : 1)
    } else if (event.key in next) {
      event.preventDefault()
      if (!available.length) return
      const first = current.cells.indexOf(available[0]), last = current.cells.indexOf(available[available.length - 1])
      const value = current.cells[Math.max(first, Math.min(last, next[event.key]))].value
      setCursor(value)
      screen.current?.querySelector<HTMLButtonElement>('[data-current="true"] [data-value="' + value + '"]')?.focus({ preventScroll: true })
    }
  }
  const grids = pages.map(page => {
    const visible = page === current
    return <div key={page.pageIndex} data-current={visible} data-page={page.pageIndex} role="radiogroup"
      aria-label={(range ? labels.endpoint[range.endpoint] + ', ' : '') + labels.part[part] + ', ' + page.caption} aria-hidden={!visible || undefined}
      ref={node => { if (node) node.inert = !visible }} className={'neui-calendar-grid ' + layout[part]}>
      {page.cells.map((cell, index) => <button key={cell.value} type="button" role="radio"
        className={'neui-date-cell neui-ripple' + (active && visible ? ' neui-focus-trackable' : '') +
          (range && part === 'day' ? ' neui-calendar-range-day' : '')}
        data-value={cell.value} disabled={cell.disabled}
        data-in-range={cell.inRange || undefined} data-band-start={cell.bandStart || undefined} data-band-end={cell.bandEnd || undefined}
        data-endpoint={cell.rangeStart || cell.rangeEnd || undefined}
        aria-label={[
          cell.accessibleLabel,
          cell.rangeStart && labels.endpoint.start.toLowerCase(),
          cell.rangeEnd && labels.endpoint.end.toLowerCase(),
        ].filter(Boolean).join(', ')}
        aria-checked={cell.selected}
        aria-current={cell.today ? 'date' : undefined} tabIndex={active && visible && cell.value === focusValue ? 0 : -1}
        style={{ gridColumnStart: cell.column }} onKeyDown={e => keys(e, index)} onClick={() => {
          if (!active || !visible) return
          if (part !== 'day' || (range && !calendarValue(range.draft[range.endpoint === 'start' ? 'end' : 'start']))) focusNext.current = true
          calendar.choose(part, cell.value)
          if (part === 'day') setCursor(cell.value)
        }}>
        <span>{cell.label}</span><span aria-hidden="true" className={range ? 'neui-check-box' : 'neui-check-radio'} />
      </button>)}
    </div>
  })
  const distance = levels.indexOf(part) - levels.indexOf(calendar.part)
  return <section data-level={part} data-direction={Math.sign(distance)} aria-hidden={!active || undefined}
    ref={node => { screen.current = node; if (node) node.inert = !active }} className="neui-date-screen">
    <div className="neui-date-nav">
      <small aria-live={active ? 'polite' : 'off'}>{range && <>{labels.endpoint[range.endpoint]} · </>}{current.caption}</small>
      {([-1, 1] as const).map((step, i) => <button type="button" key={step} className={'neui-date-page neui-ripple' + (active ? ' neui-focus-trackable' : '')}
        aria-label={labels.paging[part][i]} disabled={step < 0 ? !canBack : !canForward} onClick={() => turn(step)}>
        <span aria-hidden="true">{step < 0 ? '‹' : '›'}</span>
      </button>)}
    </div>
    {part === 'day' && <div aria-hidden="true" className="neui-calendar-grid neui-calendar-days neui-date-week">
      {current.weekdays.map((day, i) => <span key={i} title={day.fullLabel} data-weekend={day.weekend || undefined}>{day.label}</span>)}
    </div>}
    <div ref={strip} {...drag} className="neui-calendar-pager" dir="ltr">{grids}</div>
  </section>
}
