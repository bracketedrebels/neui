import { expect, test } from 'vitest'
import { attach, attachLights, referenceFrame } from '../src/reference.js'

test('offset applies once to signed CSS coordinates and SVG matrices', () => {
  const shape = { writingMode: 'vertical-rl', bounds: { left: 140, top: -50 }, matrix: { a: 2, b: 0, c: 0, d: 1, e: 140, f: -50 } }
  for (const weight of [-1, 0, 0.5, 1, 1.5]) {
    const next = attach(shape, k => ({ attachment: '1', 'attachment-inline': String(weight) })[k], { x: -40, y: 120 })
    expect(next.bounds.left).toBe(100)
    expect(next.matrix.a).toBe(2)
    expect(next.matrix.f).toBe(-50 + 120 * weight)
  }
  expect(shape.bounds.left).toBe(140)
})

test('only explicit lamp differences produce a relative translation', () => {
  const item = { lamps: [{ power: 1 }, { power: 1 }] }
  attachLights(item, { attachment: { x: 1, y: 0.25 } }, k => k === 'lamp-2-attachment-block' ? '1' : 'auto', { x: 20, y: 80 })
  expect(item.lamps[0].shift).toBeUndefined()
  expect(item.lamps[1].shift).toEqual({ x: 0, y: 60 })
})

test('submission uses its own snapshot and reuses the timeline until motion diverges', () => {
  const { win, view, ref, tracks } = fixture()
  const frame = ref.capture()
  win.scrollY = 160
  const item = { attachment: { x: 0, y: 0.5 } }
  ref.present(frame, [item])
  expect(view.style.transform).toBe('translateY(50px)')
  expect(tracks[0].frames[1].transform).toBe('translateY(-500px)')
  ref.present(ref.capture(), [item])
  expect(tracks).toHaveLength(1)
  ref.present(ref.capture(), [item, { attachment: { x: 0, y: 1 } }])
  expect(tracks[0].cancelled).toBe(true)
  expect(view.style.transform).toBe('none')
})

test('RTL endpoints and reversal share a track, disposal restores the original transform', () => {
  const { win, view, ref, tracks } = fixture(true)
  const item = { attachment: { x: 0, y: 0 }, spans: { x: { start: -800, end: 200, min: 10, max: 290, speed: 1 } } }
  ref.present(ref.capture(), [item])
  expect(tracks[0].frames.map(frame => frame.offset)).toEqual([0, 0.09, 0.81, 1])
  win.scrollX = -850
  ref.present(ref.capture(), [{ ...item, spans: { x: { ...item.spans.x, start: 50, end: 1050 } } }])
  expect(tracks).toHaveLength(1)
  expect(view.style.transformOrigin).toBe('0px 0px')
  ref.dispose()
  expect(tracks[0].cancelled).toBe(true)
  expect(view.style).toEqual({ transform: 'none', transformOrigin: 'center' })
})

test('unsupported timelines still expose the measured offset', () => {
  const { view } = fixture()
  view.ownerDocument.defaultView.ScrollTimeline = undefined
  const ref = referenceFrame(view)
  expect(ref.capture()).toEqual({ measured: { x: 0, y: 100 }, axes: [] })
})

function fixture(rtl = false) {
  const tracks = []
  const win = {
    scrollY: rtl ? 0 : 100, scrollX: 0, Animation: class { get rangeEnd() { return 'normal' } },
    ScrollTimeline: class {}, getComputedStyle: () => ({ writingMode: 'horizontal-tb', direction: rtl ? 'rtl' : 'ltr' }),
  }
  const scrollingElement = { scrollHeight: rtl ? 400 : 1400, clientHeight: 400, scrollWidth: rtl ? 1300 : 300, clientWidth: 300 }
  const view = {
    ownerDocument: { defaultView: win, scrollingElement },
    style: { transform: 'none', transformOrigin: 'center' },
    animate(frames, opts) {
      const track = { ...opts, frames, cancel() { this.cancelled = true } }
      tracks.push(track)
      return track
    },
  }
  return { win, view, ref: referenceFrame(view), tracks }
}
