import { expect, test, vi } from 'vitest'
import type { FrameContext } from '@neui-tools/landscape'
import { scrollTimeline } from './timeline.js'

test('anchors each submission to its own sample and updates the scroll range without a new animation', () => {
  const root = document.createElement('main')
  const source = { scrollTop: 80, scrollHeight: 1600, clientHeight: 600 }
  const canvas = document.createElement('canvas')
  const cancel = vi.fn()
  const setKeyframes = vi.fn()
  const animation = { cancel, effect: { setKeyframes }, rangeEnd: '' }
  const animate = vi.fn(() => animation)
  vi.stubGlobal('Animation', class { get rangeEnd() { return 'normal' } })
  Object.assign(canvas, { animate })
  Object.defineProperty(document, 'scrollingElement', { value: source, configurable: true })
  vi.stubGlobal('ScrollTimeline', class {})
  try {
    let plugin = scrollTimeline(root)
    const sample = () => {
      const frame: FrameContext = { canvas, bounds: new DOMRect(8, -20, 300, 600), start: performance.now() }
      const origin = plugin.beforeMeasure!(frame, frame.bounds)!
      expect(origin).toEqual({ left: 8, top: canvas.offsetTop })
      return () => plugin.afterRender!({ frame, origin, renderer: 'CPU', boxes: 1, ms: 1, reused: false })
    }
    const first = sample()
    source.scrollTop = 140
    first()
    expect(animate).toHaveBeenCalledWith([{ offset: 0, translate: '0 80px' }, { offset: 1, translate: '0 -1520px' }], expect.objectContaining({ rangeEnd: '1600px' }))
    source.scrollHeight += 120
    sample()()
    sample()()
    expect(setKeyframes).toHaveBeenCalledExactlyOnceWith([{ offset: 0, translate: '0 140px' }, { offset: 1, translate: '0 -1580px' }])
    expect(animation.rangeEnd).toBe('1720px')
    Object.defineProperty(canvas, 'offsetTop', { value: -96 })
    sample()()
    expect(setKeyframes).toHaveBeenLastCalledWith([
      { offset: 0, translate: '0 96px' },
      { offset: 44 / 1720, translate: '0 96px' },
      { offset: 236 / 1720, translate: '0 -96px' },
      { offset: 1, translate: '0 -96px' },
    ])
    source.scrollHeight = source.clientHeight
    sample()()
    expect(cancel).toHaveBeenCalledTimes(1)
    source.scrollHeight = 1720
    sample()()
    const pending = sample()
    plugin.dispose()
    pending()
    expect(animate).toHaveBeenCalledTimes(2)
    expect(cancel).toHaveBeenCalledTimes(2)
    plugin = scrollTimeline(root, 'document')
    sample()()
    expect(animate).toHaveBeenLastCalledWith([
      { offset: 0, translate: '0 96px' },
      { offset: 44 / 1720, translate: '0 140px' },
      { offset: 236 / 1720, translate: '0 140px' },
      { offset: 1, translate: '0 1624px' },
    ], expect.objectContaining({ rangeEnd: '1720px' }))
    plugin.dispose()
  } finally {
    Reflect.deleteProperty(document, 'scrollingElement')
    vi.unstubAllGlobals()
  }
})
