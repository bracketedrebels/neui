import type { FrameContext, LandscapePlugin } from '@neui-tools/landscape'

/** Follow vertical document scroll between submissions of one fixed, viewport-sized canvas.
 * Mount the canvas outside the observed root and dispose this binding with its scene.
 */
export function scrollTimeline(root: HTMLElement): LandscapePlugin & { dispose(): void } {
  const doc = root.ownerDocument
  const source = doc.scrollingElement
  const Timeline = (doc.defaultView as TimelineWindow | null)?.ScrollTimeline
  if (!source || !Timeline) return { dispose() {} }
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
      const extent = source.scrollHeight - source.clientHeight
      if (extent > 0 && !hasPinnedEdge(root)) samples.set(frame, { offset: source.scrollTop, extent })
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
      if (animation) (animation.effect as KeyframeEffect).setKeyframes(frames)
      else animation = frame.canvas.animate(frames, { timeline, fill: 'both' })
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

/** Record sticky state during the existing layout pass, without another layout read. */
export function markPinned(node: HTMLElement, pinned: boolean) {
  const doc = node.ownerDocument
  const fields = pinnedEdges.get(doc)
  if (!pinned) fields?.delete(node)
  else if (fields) fields.add(node)
  else pinnedEdges.set(doc, new Set([node]))
}

const pinnedEdges = new WeakMap<Document, Set<HTMLElement>>()

function hasPinnedEdge(root: HTMLElement) {
  const fields = pinnedEdges.get(root.ownerDocument)
  if (fields) for (const field of fields) if (root.contains(field)) return true
  return false
}

interface TimelineWindow extends Window {
  ScrollTimeline?: new (options: { source: Element; axis: 'y' }) => AnimationTimeline
}
