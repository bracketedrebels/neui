import { mount } from './engine.js'

export function mountLandscape(root = document.documentElement, { canvas, onFrame, plugins } = {}) {
  const engine = mount(
    root,
    (frame) => {
      if (frame.error) return
      const { renderer, boxes, ms, reused } = frame
      onFrame?.({ renderer, boxes, ms, reused })
    },
    undefined,
    canvas,
    plugins,
  )
  return { invalidate: engine.invalidate, dispose: engine.dispose }
}
