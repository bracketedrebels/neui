import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { enUS } from 'date-fns/locale/en-US'
import { afterEach, expect, it, vi } from 'vitest'
import { CalendarField, CalendarRangeField } from './fields.js'
import { calendarDraft } from '@neui-tools/kit'
import type { CalendarRangeDraft } from '@neui-tools/kit'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function Single({ initial = '' }: { initial?: string }) {
  const [draft, onChange] = useState(() => calendarDraft(initial))
  return <form><CalendarField name="date" label="Date" draft={draft} today={reference} onChange={onChange} /></form>
}

function Range() {
  const [draft, onChange] = useState<CalendarRangeDraft>({ start: {}, end: {} })
  return <form><CalendarRangeField name="period" label="Period" draft={draft} today={reference} onChange={onChange} /></form>
}

const reference = new Date(2024, 11, 12)
const payload = () => Object.fromEntries(new FormData(document.querySelector('form')!))
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name })
const radio = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('radio', { name })
const click = (name: string) => fireEvent.click(button(name))

it('preserves partial drafts, advances through the levels, restores focus, and undoes reset', () => {
  render(<Single />)
  click('Год, выбрать')
  fireEvent.click(radio('2024'))
  expect(button('Месяц, выбрать').getAttribute('aria-expanded')).toBe('true')
  expect(payload()).toEqual({})
  fireEvent.click(radio('февраль'))
  fireEvent.click(radio(/29 февраля/))
  expect(payload()).toEqual({ date: '2024-02-29' })
  click('Свернуть календарь')
  expect(document.activeElement).toBe(button('День, 29'))
  click('Сбросить дату')
  expect(payload()).toEqual({})
  click('Вернуть дату')
  expect(payload()).toEqual({ date: '2024-02-29' })
})

it('allows typed segments, excludes an invalid day, and keeps edits across Escape', () => {
  render(<Single />)
  const type = (text: string) => {
    for (const key of text) fireEvent.keyDown(document.activeElement!, { key })
  }
  button('Год, выбрать').focus()
  type('20230229')
  expect(payload()).toEqual({})
  expect(screen.getByRole('status').textContent).toContain('28')
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
  expect(document.activeElement).toBe(button('День, 29'))
  type('28')
  expect(payload()).toEqual({ date: '2023-02-28' })
  fireEvent.keyDown(document.activeElement!, { key: 'Delete' })
  expect(payload()).toEqual({})
})

it('moves the roving tab stop and browses a page without committing a selection', () => {
  render(<Single initial="2024-12-24" />)
  click('День, 24')
  const selected = radio(/24 декабря/)
  expect(selected.tabIndex).toBe(0)
  fireEvent.keyDown(selected, { key: 'ArrowDown' })
  const last = radio(/31 декабря/)
  expect(document.activeElement).toBe(last)
  expect(last.tabIndex).toBe(0)
  fireEvent.keyDown(last, { key: 'PageDown' })
  expect(document.activeElement).toBe(radio(/, 1 января/))
  expect(payload()).toEqual({ date: '2024-12-24' })
})

it('recenters the sliding window on the arrived page after a completed swipe', () => {
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
    return this.parentElement?.classList.contains('neui-calendar-pager') ? Array.from(this.parentElement.children).indexOf(this) * 320 : 0
  })
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('neui-calendar-pager') ? 320 : 0
  })
  render(<Single />)
  click('Год, выбрать')
  const current = screen.getByRole('radiogroup', { name: /1996 – 2030/ })
  const strip = current.parentElement!
  const next = current.nextElementSibling as HTMLElement
  strip.scrollLeft += 160
  fireEvent.scroll(strip)
  expect(current.dataset.current).toBe('true')
  strip.scrollLeft = next.offsetLeft
  fireEvent(strip, new Event('scrollend'))
  expect(screen.getByRole('radiogroup', { name: /2031 – 2065/ })).toBe(next)
  expect(strip.scrollLeft).toBe(next.offsetLeft)
  expect(strip.childElementCount).toBe(3)
  expect(payload()).toEqual({})
})

it('shares a calendar across endpoints and submits an inclusive interval across years', () => {
  render(<Range />)
  click('Начало периода, День, выбрать')
  fireEvent.click(radio(/31 декабря/))
  expect(button('Конец периода, День, выбрать').getAttribute('aria-expanded')).toBe('true')
  expect(radio(/30 декабря/).disabled).toBe(true)
  expect(payload()).toEqual({})
  click('Следующий месяц')
  fireEvent.click(radio(/, 2 января/))
  const expected = { 'period.start': '2024-12-31', 'period.end': '2025-01-02' }
  expect(payload()).toEqual(expected)
  expect(radio(/, 1 января/).dataset.inRange).toBe('true')
  expect(radio(/, 2 января/).dataset.bandEnd).toBe('true')
  click('Сбросить период')
  expect(payload()).toEqual({})
  click('Вернуть период')
  expect(payload()).toEqual(expected)
})

it('starts with the upper bound and accepts a same-day interval', () => {
  render(<Range />)
  click('Конец периода, День, выбрать')
  fireEvent.click(radio(/, 1 декабря/))
  expect(radio(/, 2 декабря/).disabled).toBe(true)
  fireEvent.click(radio(/, 1 декабря/))
  expect(payload()).toEqual({ 'period.start': '2024-12-01', 'period.end': '2024-12-01' })
})

it('uses the supplied locale for segment order, names, and the grid', () => {
  render(<CalendarField name="date" label="Date" draft={{}} onChange={() => {}} locale={enUS} today={reference} />)
  expect(screen.getAllByRole('button')[0]).toBe(button('Month, choose'))
  click('Day, choose')
  expect(screen.getByRole('radiogroup', { name: /December 2024/ })).toBeTruthy()
})

it('retains invalid typed days in an inherited month for correction', () => {
  function Example() {
    const [draft, onChange] = useState<CalendarRangeDraft>({ start: calendarDraft('2024-02-01'), end: {} })
    return <form><CalendarRangeField label="Period" name="period" draft={draft} onChange={onChange} /></form>
  }
  render(<Example />)
  const day = button('Конец периода, День, выбрать')
  day.focus()
  for (const key of '31') fireEvent.keyDown(day, { key })
  expect(day.textContent).toBe('31')
  expect(screen.getByRole('status').textContent).toContain('29')
  expect(payload()).toEqual({})
  for (const key of '29') fireEvent.keyDown(day, { key })
  expect(payload()).toEqual({ 'period.start': '2024-02-01', 'period.end': '2024-02-29' })
})
