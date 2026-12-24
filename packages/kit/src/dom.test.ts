import { afterEach, expect, test, vi } from 'vitest'
import { mountKit } from './dom.js'

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('both lamps follow the nearest trackable across focus, resize and footer resizing', () => {
  const { field, clear, save, editor, footerRect, dispose } = fixture()
  const lengths = () => {
    window.dispatchEvent(new Event('resize'))
    vi.advanceTimersByTime(20)
    // 300 × 300 square, perimeter 1200px.
    return [1, 2].map(n => parseFloat(field.style.getPropertyValue('--ls-lamp-' + n + '-len')) * 12)
  }
  try {
    field.querySelector('textarea')!.focus()
    vi.advanceTimersByTime(20)
    field.style.setProperty('--neui-caret-y', '-36px')
    expect(lengths()).toEqual([96, 96])
    editor.mockReturnValue(new DOMRect(0, 60, 300, 120))
    window.dispatchEvent(new Event('resize'))
    vi.advanceTimersByTime(20)
    expect(lengths()).toEqual([120, 120])
    expect(field.style.getPropertyValue('--ls-lamp-1-at')).toBe('30%')
    field.style.setProperty('--neui-band', '24px')
    expect(lengths()).toEqual([24, 24])
    field.style.setProperty('--neui-band', '0px')
    expect(lengths()).toEqual([0, 0])
    field.style.setProperty('--neui-band', 'auto')
    field.style.removeProperty('--neui-caret-y')
    clear.focus()
    vi.advanceTimersByTime(20)
    expect(lengths()).toEqual([36, 36])
    save.focus()
    vi.advanceTimersByTime(20)
    expect(lengths()).toEqual([44, 44])
    footerRect.mockReturnValue(new DOMRect(180, 246, 120, 48))
    window.dispatchEvent(new Event('resize'))
    vi.advanceTimersByTime(20)
    expect(lengths()).toEqual([48, 48])
  } finally {
    dispose()
  }
})

test('mount, focus and disposal preserve every application-owned node and selector', () => {
  const { field, clear, dispose } = fixture()
  const nodes = [...field.querySelectorAll('*')]
  try {
    clear.focus()
    vi.advanceTimersByTime(20)
    expect([...field.querySelectorAll('*')]).toEqual(nodes)
    expect(field.querySelector(':scope > div:first-child > textarea + button')).toBe(clear)
    expect(field.querySelector(':scope > footer:last-child')).toBeTruthy()
    expect(document.querySelector('canvas')).toBeNull()
  } finally {
    dispose()
  }
  expect([...field.querySelectorAll('*')]).toEqual(nodes)
  expect(field.className).toBe('neui-ridge')
})

function fixture() {
  class Observer { observe() {} unobserve() {} disconnect() {} }
  vi.stubGlobal('ResizeObserver', Observer)
  vi.stubGlobal('IntersectionObserver', Observer)
  vi.stubGlobal('CSS', { registerProperty() {}, supports: () => true })
  vi.useFakeTimers()
  const original = Element.prototype.getAnimations
  Element.prototype.getAnimations = () => []
  document.body.innerHTML = `
    <section class="neui-ridge">
      <div class="neui-focus-trackable">
        <textarea></textarea>
        <button class="neui-focus-trackable">Clear</button>
      </div>
      <footer><button class="neui-focus-trackable">Save</button></footer>
    </section>`
  const field = document.querySelector('section')!
  const row = field.querySelector('div')!
  const [clear, save] = field.querySelectorAll('button')
  vi.spyOn(field, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 300))
  const editor = vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 60, 300, 96))
  vi.spyOn(clear, 'getBoundingClientRect').mockReturnValue(new DOMRect(250, 90, 36, 36))
  vi.spyOn(field.querySelector('footer')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 246, 300, 54))
  const footerRect = vi.spyOn(save, 'getBoundingClientRect').mockReturnValue(new DOMRect(180, 246, 120, 44))
  const unmount = mountKit()
  function dispose() {
    unmount()
    if (original) Element.prototype.getAnimations = original
    else Reflect.deleteProperty(Element.prototype, 'getAnimations')
  }
  return { field, clear, save, editor, footerRect, dispose }
}
