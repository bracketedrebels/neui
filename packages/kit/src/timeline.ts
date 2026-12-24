import type { FrameContext, LandscapePlugin } from '@neui-tools/landscape'

/** Follow vertical document scroll between submissions of one fixed, viewport-sized canvas.
 * Mount the canvas outside the observed root and dispose this binding with its scene.
 */
export function scrollTimeline(root: HTMLElement): LandscapePlugin & { dispose(): void } {
  const doc = root.ownerDocument
  const source = doc.scrollingElement
  const Timeline = (doc.defaultView as TimelineWindow | null)?.ScrollTimeline
  const animationAPI = doc.defaultView?.Animation?.prototype
  if (!source || !Timeline || !animationAPI || !('rangeEnd' in animationAPI)) return { dispose() {} }
  const timeline = new Timeline({ source, axis: 'y' })
  const samples = new WeakMap<FrameContext, { offset: number; extent: number }>()
  let disposed = false
  let target: HTMLCanvasElement | undefined
  let animation: Animation | undefined
  let anchor = NaN
  let range = 0

  function reset() {
    animation?.cancel()
    animation = undefined
    target = undefined
    anchor = NaN
  }

  return {
    beforeMeasure(frame, origin) {
      if (disposed) return origin
      // getBoundingClientRect includes the compensation for the previous frame.
      // Geometry for the next submission always starts at the viewport edge.
      // Do not infer the browser's timeline range from clientHeight. Mobile
      // chrome can change the scrollport without changing the layout viewport.
      // The document height is an upper bound, not a progress denominator.
      const extent = source.scrollHeight
      if (extent > source.clientHeight) samples.set(frame, { offset: source.scrollTop, extent })
      return { left: origin.left, top: 0 }
    },
    afterRender({ frame }) {
      if (disposed) return
      const sample = samples.get(frame)
      if (!sample) {
        reset()
        return
      }
      if (target !== frame.canvas) reset()
      const { offset, extent } = sample
      if (anchor === offset && range === extent) return
      // At scrollTop = y the previous image moves by measuredY - y.
      const frames = [{ translate: '0 ' + offset + 'px' }, { translate: '0 ' + (offset - extent) + 'px' }]
      // Explicitly map one scroll pixel to one translation pixel, including
      // while the viewport changes between measurement and presentation.
      const rangeEnd = extent + 'px'
      if (animation) {
        if (range !== extent) Reflect.set(animation, 'rangeEnd', rangeEnd)
        const effect = animation.effect as KeyframeEffect
        effect.setKeyframes(frames)
      } else {
        const timing = { timeline, fill: 'both' as const, rangeEnd }
        animation = frame.canvas.animate(frames, timing)
      }
      target = frame.canvas
      anchor = offset
      range = extent
    },
    dispose() {
      disposed = true
      reset()
    },
  }
}

interface TimelineWindow extends Window {
  ScrollTimeline?: new (options: { source: Element; axis: 'y' }) => AnimationTimeline
}
