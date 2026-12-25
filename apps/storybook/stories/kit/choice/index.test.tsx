import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { ChoicePicker, RadioField } from './picker.js'
import type { Option } from '@neui-tools/kit'

const options: readonly Option[] = Array.from({ length: 144 }, (_, i) =>
  [String(i), 'Задача ' + i, i === 140 ? 'Отчёт' : undefined, i === 1])
const button = (name: RegExp) => screen.getByRole('button', { name })
const payload = () => new FormData(document.querySelector('form')!).getAll('items')

function Example({ multiple = false, initial = [], source = options }: {
  multiple?: boolean
  initial?: string[]
  source?: readonly Option[]
}) {
  const [selected, setSelected] = useState(initial)
  return <form>
    <ChoicePicker name="items" label="Задачи" options={source} multiple={multiple} selected={selected}
      onChange={setSelected} clearable />
  </form>
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('preserves filtered choices and session order, promotes selected rows on reopen and restores the trigger', () => {
  render(<Example multiple initial={['142']} />)
  fireEvent.click(button(/^Задача 142/))
  expect(document.activeElement).toBe(screen.getAllByRole('checkbox')[0])
  fireEvent.click(screen.getByRole('checkbox', { name: 'Задача 2' }))
  expect(screen.getAllByRole<HTMLInputElement>('checkbox')[1].value).toBe('0')
  const search = screen.getByRole('searchbox')
  fireEvent.change(search, { target: { value: ' ОТЧЕТ 140 ' } })
  expect(screen.getAllByRole('checkbox')).toHaveLength(1)
  fireEvent.click(screen.getByRole('checkbox'))
  expect(payload()).toEqual(['142', '2', '140'])
  fireEvent.change(search, { target: { value: 'нет' } })
  expect(screen.getByRole('status').textContent).toContain('Совпадений нет')
  fireEvent.click(button(/Очистить поиск/))
  expect(document.activeElement).toBe(search)
  fireEvent.keyDown(search, { key: 'Escape' })
  const trigger = button(/^Раскрыть Задачи/)
  expect(document.activeElement).toBe(trigger)
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  expect(trigger.textContent).toContain('Ещё 2')
  fireEvent.click(trigger)
  expect(screen.getAllByRole<HTMLInputElement>('checkbox').slice(0, 3).map(row => row.value)).toEqual(['142', '2', '140'])
  expect(payload()).toEqual(['142', '2', '140'])
})

it('skips disabled radios, jumps to unmounted rows by keyboard and serializes only the controlled selection', () => {
  render(<Example />)
  fireEvent.click(button(/^Раскрыть/))
  const search = screen.getByRole('searchbox')
  fireEvent.keyDown(search, { key: 'ArrowDown' })
  const radio = () => document.activeElement as HTMLInputElement
  expect(radio().value).toBe('0')
  fireEvent.keyDown(radio(), { key: 'ArrowDown' })
  expect(radio().value).toBe('2')
  expect(payload()).toEqual(['2'])
  fireEvent.keyDown(radio(), { key: 'End' })
  expect(radio().value).toBe('143')
  expect(radio().checked).toBe(true)
  expect(payload()).toEqual(['143'])
  expect(screen.getAllByRole('radio').length).toBeLessThan(30)
  fireEvent.change(search, { target: { value: 'отчет' } })
  expect(payload()).toEqual(['143'])
  fireEvent.keyDown(search, { key: 'Escape' })
  expect(payload()).toEqual(['143'])
  const clear = button(/^Сбросить/)
  fireEvent.click(clear)
  expect(payload()).toEqual([''])
  expect(button(/^Вернуть/)).toBe(clear)
  fireEvent.click(clear)
  expect(payload()).toEqual(['143'])
})

it('uses a compact disclosure for short lists and never submits hidden rows twice', () => {
  render(<Example source={options.slice(0, 6)} initial={['3']} />)
  expect(screen.queryByRole('searchbox')).toBeNull()
  fireEvent.click(button(/Задача 3/))
  expect(screen.getAllByRole('radio')).toHaveLength(6)
  expect(screen.queryByRole('searchbox')).toBeNull()
  fireEvent.click(screen.getByRole('radio', { name: 'Задача 5' }))
  expect(payload()).toEqual(['5'])
  fireEvent.click(button(/^Свернуть/))
  expect(payload()).toEqual(['5'])
})

it('keeps inline rows in source order without a disclosure', () => {
  const change = vi.fn()
  render(<RadioField name="kind" label="Тип" options={options.slice(0, 4)} value="3" onChange={change} />)
  const radios = screen.getAllByRole<HTMLInputElement>('radio')
  expect(radios[0].value).toBe('0')
  expect(radios[1].disabled).toBe(true)
  expect(radios[3].checked).toBe(true)
  expect(screen.queryByRole('button')).toBeNull()
  fireEvent.click(radios[2])
  expect(change).toHaveBeenCalledWith('2')
})

it('recycles fixed slots without moving a focused checkbox or changing full list height', () => {
  render(<Example multiple initial={['0']} />)
  const catalog = document.querySelector<HTMLElement>('.neui-catalog')!
  const probe = catalog.querySelector('.neui-pitch')!
  let top = 0
  vi.spyOn(probe, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, 1, 64))
  vi.spyOn(catalog, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, top, 400, 144 * 64))
  vi.useFakeTimers()
  fireEvent.click(button(/^Задача 0/))
  const focused = document.activeElement!
  const slot = focused.closest('.neui-catalog-row')
  for (const index of [132, 0, 132]) {
    top = -index * 64
    act(() => { fireEvent.scroll(window); vi.advanceTimersByTime(32) })
    expect(!!screen.queryByRole('checkbox', { name: 'Задача 143' })).toBe(index === 132)
    expect(document.activeElement).toBe(focused)
    expect(focused.closest('.neui-catalog-row')).toBe(slot)
    expect(catalog.style.getPropertyValue('--neui-catalog-rows')).toBe('144')
    expect(catalog.querySelectorAll('label').length).toBeLessThan(30)
    expect(payload()).toEqual(['0'])
  }
})

it('retires only the rows covered by the animated window, without leaving controls behind', async () => {
  render(<Example multiple />)
  const list = document.querySelector('.neui-catalog')!
  const panel = list.querySelector('.neui-catalog-window')!
  vi.spyOn(list.querySelector('.neui-pitch')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1, 64))
  vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 210))
  let finish!: () => void
  const finished = new Promise<void>(resolve => { finish = resolve })
  Object.defineProperty(panel, 'getAnimations', { value: () => [{ transitionProperty: 'height', finished }] })
  fireEvent.click(button(/^Раскрыть/))
  const slot = list.querySelector('[data-choice-index="2"] .neui-row-copy')!
  fireEvent.click(button(/^Свернуть/))
  expect(slot.isConnected).toBe(true)
  expect(slot.closest('label')?.getAttribute('aria-hidden')).toBe('true')
  expect(list.querySelectorAll('.neui-choice')).toHaveLength(4)
  expect(list.querySelectorAll('input')).toHaveLength(0)
  await act(async () => { finish(); await finished })
  expect(list.querySelectorAll('.neui-choice')).toHaveLength(1)
})

it('retains the focused key when an open catalogue changes and handles repeated search navigation', () => {
  const view = render(<Example initial={['0']} />)
  fireEvent.click(button(/^Раскрыть/))
  const search = screen.getByRole('searchbox')
  for (let i = 0; i < 2; i++) {
    act(() => search.focus())
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Задача 0' }))
  }
  const fresh = options.map<Option>(option => option[0] === '0' ? ['0', 'Новая задача'] : option)
  view.rerender(<Example initial={['0']} source={fresh} />)
  expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Новая задача' }))
  expect(payload()).toEqual(['0'])
})

it('moves across virtual checkboxes without changing values until activated', () => {
  render(<Example multiple />)
  fireEvent.click(button(/^Раскрыть/))
  fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'ArrowDown' })
  const current = () => document.activeElement as HTMLInputElement
  fireEvent.keyDown(current(), { key: 'Tab' })
  expect(current().value).toBe('2')
  fireEvent.keyDown(current(), { key: 'End' })
  expect(current().value).toBe('143')
  expect(payload()).toEqual([])
  fireEvent.click(current())
  expect(payload()).toEqual(['143'])
  fireEvent.keyDown(current(), { key: 'Tab', shiftKey: true })
  expect(current().value).toBe('142')
  fireEvent.keyDown(current(), { key: 'Escape' })
  expect(payload()).toEqual(['143'])
})
