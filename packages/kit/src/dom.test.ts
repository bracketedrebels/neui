import { afterEach, expect, test, vi } from 'vitest'
import { mountKit } from './dom.js'
import { lightTravel } from './frame.js'

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('the entire filament must fit between the tangents once a cap sticks', () => {
  const field = { height: 300, radius: 40, half: 30, above: 0, below: 0 }
  expect(lightTravel({ ...field, y: 120 })).toEqual({ up: 50, down: 110 })
  expect(lightTravel({ ...field, y: 70 })).toBeNull()
  expect(lightTravel({ ...field, y: 230 })).toBeNull()
  expect(lightTravel({ ...field, y: 68, above: 17 })).toEqual({ up: 17, down: 162 })
  expect(lightTravel({ ...field, y: 120, below: 21 })).toEqual({ up: 50, down: 131 })
})

test('both lamps follow the nearest trackable across focus, resize and pinned layout changes', () => {
  const { field, clear, save, editor, pinned, dispose } = fixture()
  const lengths = () => {
    document.dispatchEvent(new Event('landscape:beforemeasure'))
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
    // Layout can advance before the tracker receives its ResizeObserver callback.
    pinned.mockReturnValue(new DOMRect(180, 246, 120, 48))
    expect(lengths()).toEqual([48, 48])
  } finally {
    dispose()
  }
})

test('a document scene prepares before scrolling and releases the timeline after a tap', () => {
  const { field, clear, dispose } = fixture()
  const layer = document.createElement('canvas')
  layer.setAttribute('data-neui-landscape-auto', '')
  layer.style.setProperty('position-anchor', '--ls-focus')
  document.body.append(layer)
  const traveling = () => layer.hasAttribute('data-neui-light-travel')
  try {
    clear.focus()
    vi.advanceTimersByTime(20)
    document.documentElement.dispatchEvent(new Event('landscape:beforemeasure'))
    expect(traveling()).toBe(false)
    field.dispatchEvent(new Event('pointerdown'))
    expect(traveling()).toBe(true)
    vi.advanceTimersByTime(400)
    expect(traveling()).toBe(false)
    field.dispatchEvent(new Event('wheel'))
    expect(traveling()).toBe(true)
  } finally {
    dispose()
  }
  expect(traveling()).toBe(false)
  expect(layer.style.getPropertyValue('--_neui-light-scroll')).toBe('')
  expect(layer.style.getPropertyValue('position-anchor')).toBe('--ls-focus')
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
  const pinned = vi.spyOn(save, 'getBoundingClientRect').mockReturnValue(new DOMRect(180, 246, 120, 44))
  const unmount = mountKit()
  function dispose() {
    unmount()
    if (original) Element.prototype.getAnimations = original
    else Reflect.deleteProperty(Element.prototype, 'getAnimations')
  }
  return { field, clear, save, editor, pinned, dispose }
}
