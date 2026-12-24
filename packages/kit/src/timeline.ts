import type { FrameContext, LandscapePlugin } from '@neui-tools/landscape'

/** Follow vertical document scroll between submissions of one fixed canvas with optional symmetric vertical bleed.
 * Mount the canvas outside the observed root and dispose this binding with its scene.
 */
export function scrollTimeline(root: HTMLElement): LandscapePlugin & { dispose(): void } {
  const doc = root.ownerDocument
  const source = doc.scrollingElement
  const Timeline = (doc.defaultView as TimelineWindow | null)?.ScrollTimeline
  const animationAPI = doc.defaultView?.Animation?.prototype
  if (!source || !Timeline || !animationAPI || !('rangeEnd' in animationAPI)) return { dispose() {} }
  const timeline = new Timeline({ source, axis: 'y' })
  const samples = new WeakMap<FrameContext, { offset: number; extent: number; bleed: number }>()
  let disposed = false
  let target: HTMLCanvasElement | undefined
  let animation: Animation | undefined
  let anchor = NaN
  let range = 0
  let margin = 0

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
      // A fixed canvas has an untransformed offsetTop even during inertia.
      // Do not infer the browser's timeline range from clientHeight. Mobile
      // chrome can change the scrollport without changing the layout viewport.
      // The document height is an upper bound, not a progress denominator.
      const extent = source.scrollHeight
      const top = frame.canvas.offsetTop
      if (extent > source.clientHeight) samples.set(frame, { offset: source.scrollTop, extent, bleed: -top })
      return { left: origin.left, top }
    },
    afterRender({ frame }) {
      if (disposed) return
      const sample = samples.get(frame)
      if (!sample) {
        reset()
        return
      }
      if (target !== frame.canvas) reset()
      const { offset, extent, bleed } = sample
      if (anchor === offset && range === extent && margin === bleed) return
      // At scrollTop = y the previous image moves by measuredY - y.
      // Extend the two ends as plateaus so even a stalled renderer cannot
      // translate the edge of a padded bitmap into the viewport.
      const key = (y: number) => ({ offset: y / extent, translate: '0 ' + (offset - y) + 'px' })
      const start = bleed > 0 ? Math.max(0, offset - bleed) : 0
      const end = bleed > 0 ? Math.min(extent, offset + bleed) : extent
      const first = key(start)
      const last = key(end)
      const frames = [first, last]
      if (start > 0) frames.unshift({ ...first, offset: 0 })
      if (end < extent) frames.push({ ...last, offset: 1 })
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
      margin = bleed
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
