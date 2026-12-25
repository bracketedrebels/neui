import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { returnToStart, revealRow, useVirtualWindow } from './window.js'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('clips to the nearest scroller, updates on ancestor scroll, and clamps out-of-view ranges', () => {
  function Window() {
    const { list, range } = useVirtualWindow({ rowHeight: 40, count: 100, overscan: 1 })
    return <div style={{ overflowY: 'auto' }}><div ref={list}>{range.first}–{range.end}</div></div>
  }
  vi.useFakeTimers()
  const { container } = render(<Window />)
  const parent = container.firstElementChild!
  const list = parent.firstElementChild!
  vi.spyOn(parent, 'clientHeight', 'get').mockReturnValue(200)
  vi.spyOn(parent, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 500, 200))
  const host = vi.spyOn(list, 'getBoundingClientRect')
  for (const [top, expected] of [[-300, '9–16'], [950, '0–0'], [-5000, '100–100']] as const) {
    host.mockReturnValue(new DOMRect(0, top, 500, 4000))
    act(() => { fireEvent.scroll(parent); vi.advanceTimersByTime(32) })
    expect(list.textContent).toBe(expected)
  }
})

it('holds the first window during disclosure, buffers flings and respects fixed overscan', () => {
  function Window({ overscan }: { overscan?: number }) {
    const { list, range } = useVirtualWindow({ rowHeight: 40, count: 144, overscan })
    return <div style={{ overflowY: 'auto' }}><div ref={list}>{range.first}–{range.end}</div></div>
  }
  vi.useFakeTimers()
  const { container, rerender } = render(<Window />)
  const parent = container.firstElementChild!
  const list = parent.firstElementChild!
  const height = vi.spyOn(parent, 'clientHeight', 'get').mockReturnValue(420)
  const host = vi.spyOn(list, 'getBoundingClientRect')
  const scroll = (offset: number) => {
    host.mockReturnValue(new DOMRect(0, -offset, 400, 144 * 40))
    act(() => { fireEvent.scroll(parent); vi.advanceTimersByTime(32) })
    return list.textContent
  }
  for (const offset of [-295, -182, -63, -85, 0]) expect(scroll(offset)).toBe('0–17')
  expect(scroll(1200)).toBe('24–52')
  expect(scroll(1040)).toBe('15–43')
  height.mockReturnValue(480)
  act(() => { fireEvent.resize(window); vi.advanceTimersByTime(32) })
  expect(list.textContent).toBe('14–44')
  rerender(<Window overscan={0} />)
  expect(scroll(1200)).toBe('30–42')
  expect(scroll(1040)).toBe('26–38')
})

it('keeps focus between pinned controls and rebases using the original section', () => {
  const { container } = render(<div style={{ overflowY: 'auto' }}>
    <section className="neui-ridge ls-sticky">
      <header style={{ top: '40px' }} />
      <div className="neui-choice"><input /></div>
      <footer />
    </section>
  </div>)
  const parent = container.firstElementChild!
  const field = parent.querySelector('section')!
  const row = field.querySelector<HTMLElement>('.neui-choice')!
  const target = row.querySelector('input')!
  vi.spyOn(parent, 'clientHeight', 'get').mockReturnValue(500)
  vi.spyOn(field, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -960, 300, 2400))
  vi.spyOn(field.querySelector('header')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 40, 300, 60))
  vi.spyOn(field.querySelector('footer')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 440, 300, 48))
  const bounds = vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 420, 300, 56))
  parent.scrollTop = 1000
  revealRow(target)
  expect(parent.scrollTop).toBe(1036)
  bounds.mockReturnValue(new DOMRect(0, 64, 300, 56))
  revealRow(target)
  expect(parent.scrollTop).toBe(1000)
  returnToStart(row)
  expect(parent.scrollTop).toBe(0)
})
