import { map } from 'rxjs'
import type { LandscapePlugin, MeasuredSupport } from '@neui-tools/landscape'

/** Join the native sticky ends to the visible sides of one square section before solving. */
export function stickyContour(section: HTMLElement): LandscapePlugin {
  const head = section.querySelector<HTMLElement>(':scope > header')!
  const foot = section.querySelector<HTMLElement>(':scope > footer')!
  const caption = head.querySelector('label')!
  const style = getComputedStyle(section)
  return {
    afterMeasure: map(scene => {
      const box = section.getBoundingClientRect()
      const upper = head.getBoundingClientRect()
      const lower = foot.getBoundingClientRect()
      const label = caption.getBoundingClientRect()
      const padding = parseFloat(style.getPropertyValue('--neui-gap-padding')) || 0
      const start = upper.bottom - box.top
      const end = lower.top - box.top
      const supports = scene.supports.map(support => {
        const { element, length } = support
        if (element === head) {
          // Clockwise from the square top-left corner. Remove the bottom
          // chord and open the caption notch across the path seam.
          const bottom = length - upper.height
          return cut(support, [0, label.right - upper.left + padding],
            [bottom - upper.width, bottom], [length - padding, length])
        }
        if (element === foot) return cut(support, [0, lower.width])
        if (element !== section) return support
        // The left side runs upwards, so measure it backwards from the seam.
        if (end <= start) return cut(support, [0, length])
        return cut(support, [0, box.width + start], [box.width + end, length - end], [length - start, length])
      })
      return { ...scene, supports }
    }),
  }
}

function cut(support: MeasuredSupport, ...ranges: [number, number][]): MeasuredSupport {
  const unit = (value: number) => Math.min(1, Math.max(0, value / support.length))
  const gaps = ranges.map(([a, b]) => [unit(a), unit(b)] as const)
  return { ...support, gaps: [...support.gaps, ...gaps] }
}
