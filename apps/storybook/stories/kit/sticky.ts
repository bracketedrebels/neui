import { map } from 'rxjs'
import type { FrameContext, LandscapePlugin, MeasuredSupport } from '@neui-tools/landscape'

/** Join the native sticky ends to the visible sides of one square section before solving. */
export function stickyContour(section: HTMLElement, invalidate: () => void): LandscapePlugin & { dispose(): void } {
  const head = section.querySelector<HTMLElement>(':scope > header')!
  const foot = section.querySelector<HTMLElement>(':scope > footer')!
  const caption = head.querySelector('label')!
  const style = getComputedStyle(section)
  const captures = new WeakMap<FrameContext, { key: string; rect: DOMRect }>()
  const prepared = new WeakSet<FrameContext>()
  let installed = ''
  let pending = false
  let failed = ''
  let url = ''
  let disposed = false
  const sizeKey = (rect: DOMRect) => [rect.width, rect.height, devicePixelRatio].join('/')
  return {
    dispose() {
      disposed = true
      foot.style.removeProperty('--footer-material')
      foot.removeAttribute('data-material')
      if (url) URL.revokeObjectURL(url)
    },
    afterMeasure: map(scene => {
      const box = section.getBoundingClientRect()
      const upper = head.getBoundingClientRect()
      const lower = foot.getBoundingClientRect()
      const label = caption.getBoundingClientRect()
      const padding = parseFloat(style.getPropertyValue('--neui-gap-padding')) || 0
      const start = upper.bottom - box.top
      // The experiment has a static footer material. Position and viewport
      // height do not affect its local pixels, so never recapture on scroll.
      const key = sizeKey(lower)
      const attached = installed === key
      if (attached) prepared.add(scene.frame)
      if (!attached && !pending && key !== failed && lower.top >= 0 && lower.bottom + 8 <= scene.frame.bounds.bottom) {
        captures.set(scene.frame, { key, rect: lower })
      }
      // Extend the straight sides behind the opaque sticky footer so a
      // reverse fling can uncover them before the next submission arrives.
      const end = attached ? Math.min(box.height, scene.frame.bounds.bottom - box.top) : lower.top - box.top
      const supports = scene.supports.map(support => {
        const { element, length } = support
        if (element === head) {
          // Clockwise from the square top-left corner. Remove the bottom
          // chord and open the caption notch across the path seam.
          const bottom = length - upper.height
          return cut(support, [0, label.right - upper.left + padding],
            [bottom - upper.width, bottom], [length - padding, length])
        }
        if (element === foot) return cut(support, [0, attached ? length : lower.width])
        if (element !== section) return support
        // The left side runs upwards, so measure it backwards from the seam.
        if (end <= start) return cut(support, [0, length])
        return cut(support, [0, box.width + start], [box.width + end, length - end], [length - start, length])
      })
      return { ...scene, supports }
    }),
    afterRender({ frame }) {
      if (disposed) return
      // Switch ownership on the frame that actually omits the original arc.
      if (prepared.has(frame)) {
        const background = 'url("' + url + '")'
        if (foot.style.getPropertyValue('--footer-material') !== background) {
          foot.style.setProperty('--footer-material', background)
          foot.setAttribute('data-material', '')
        }
        return
      }
      const capture = captures.get(frame)
      if (!capture) return
      const { key, rect } = capture
      const { canvas, bounds } = frame
      const sx = canvas.width / bounds.width
      const sy = canvas.height / bounds.height
      const tile = document.createElement('canvas')
      tile.width = Math.round((rect.width + 16) * sx)
      tile.height = Math.round((rect.height + 8) * sy)
      const ctx = tile.getContext('2d')
      if (!ctx) return
      // Read the submitted swap texture before presentation. Only a small
      // detached 2D crop is needed, never a second Landscape scene.
      ctx.drawImage(canvas, Math.round((rect.left - bounds.left - 8) * sx),
        Math.round((rect.top - bounds.top) * sy), tile.width, tile.height, 0, 0, tile.width, tile.height)
      pending = true
      tile.toBlob(async blob => {
        if (!blob || disposed) {
          failed = key
          pending = false
          return
        }
        const next = URL.createObjectURL(blob)
        try {
          const image = new Image()
          image.src = next
          await image.decode()
          if (disposed || sizeKey(foot.getBoundingClientRect()) !== key) return
          if (url) URL.revokeObjectURL(url)
          url = next
          installed = key
        } catch {
          // Keep the original three-support scene when images are blocked.
          failed = key
        } finally {
          if (url !== next) URL.revokeObjectURL(next)
          pending = false
          if (!disposed) invalidate()
        }
      })
    },
  }
}

function cut(support: MeasuredSupport, ...ranges: [number, number][]): MeasuredSupport {
  const unit = (value: number) => Math.min(1, Math.max(0, value / support.length))
  const gaps = ranges.map(([a, b]) => [unit(a), unit(b)] as const)
  return { ...support, gaps: [...support.gaps, ...gaps] }
}
