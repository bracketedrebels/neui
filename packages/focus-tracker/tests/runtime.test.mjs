import { afterEach, expect, it, vi } from 'vitest'
import { mountFocusTracker } from '../index.js'
import { neuiFocusTracker } from '../vite.js'

afterEach(() => vi.unstubAllGlobals())

it('registers geometry once per document, shares active owners and releases the prefix', () => {
  const registerProperty = vi.fn()
  vi.stubGlobal('CSS', { registerProperty })
  const options = { prefix: '--unit', trackerClass: 'group', trackableClass: 'field' }
  const first = mountFocusTracker(document, options)
  const second = mountFocusTracker(document, options)
  expect(registerProperty.mock.calls.map(([spec]) => [spec.inherits, spec.syntax])).toEqual([
    ...Array(8).fill([false, '<length>']), [false, '<number>'],
  ])
  first.dispose()
  first.dispose()
  expect(() => mountFocusTracker(document, { prefix: '--unit' })).toThrow(/different markers/)
  second.dispose()
  const third = mountFocusTracker(document, { prefix: '--unit' })
  expect(registerProperty).toHaveBeenCalledTimes(9)
  third.dispose()
})

it('validates options for both the browser and the Vite entry', () => {
  for (const options of [{ prefix: 'bad' }, { trackableClass: 'two classes' }, { trackerClass: '' }]) {
    expect(() => neuiFocusTracker(options)).toThrow(TypeError)
    expect(() => mountFocusTracker(document, options)).toThrow(TypeError)
  }
})

it('coalesces reads, preserves shared observers and skips measurements within the same target', async () => {
  const observe = vi.fn(), unobserve = vi.fn(), disconnect = vi.fn()
  class Observer { observe = observe; unobserve = unobserve; disconnect = disconnect }
  vi.stubGlobal('ResizeObserver', Observer)
  vi.stubGlobal('IntersectionObserver', Observer)
  vi.stubGlobal('CSS', { registerProperty() {} })
  const frame = vi.fn()
  vi.stubGlobal('requestAnimationFrame', callback => { frame(callback); return frame.mock.calls.length })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const measure = () => frame.mock.lastCall[0]()
  const readRect = vi.spyOn(Element.prototype, 'getBoundingClientRect')
  const original = Element.prototype.getAnimations
  Element.prototype.getAnimations = () => []
  document.body.innerHTML = '<main class="group"><div class="group"><label class="field"><input><button>A</button></label><button class="field">B</button></div></main>'
  const [outer, inner] = document.querySelectorAll('.group')
  const [field, other] = document.querySelectorAll('.field')
  document.querySelector('input').focus()
  let owner
  try {
    owner = mountFocusTracker(document, { prefix: '--test-focus', trackableClass: 'field', trackerClass: 'group' })
    measure()
    expect(readRect).toHaveBeenCalledTimes(3)
    expect(outer.style.getPropertyValue('--test-focus-active')).toBe('1')
    field.querySelector('button').focus()
    await Promise.resolve()
    expect(frame).toHaveBeenCalledTimes(1)
    for (let i = 0; i < 10; i++) inner.dispatchEvent(new Event('scroll'))
    expect(frame).toHaveBeenCalledTimes(2)
    const writes = vi.spyOn(inner.style, 'setProperty')
    measure()
    expect(writes).not.toHaveBeenCalled()
    other.focus()
    measure()
    expect(unobserve).toHaveBeenCalledWith(field)
    expect(unobserve).not.toHaveBeenCalledWith(inner)
    expect(unobserve).not.toHaveBeenCalledWith(outer)
    other.blur()
    await Promise.resolve()
    expect(outer.style.getPropertyValue('--test-focus-active')).toBe('0')
    expect(disconnect).toHaveBeenCalled()
  } finally {
    owner?.dispose()
    vi.restoreAllMocks()
    if (original) Element.prototype.getAnimations = original
    else delete Element.prototype.getAnimations
    document.body.replaceChildren()
  }
})
