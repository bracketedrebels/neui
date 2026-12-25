import type { FrameContext, LandscapePlugin } from '@neui-tools/landscape'

/** Present one solved scene in document space with native sticky end caps. */
export function pinMaterial(host: HTMLElement, caps: (HTMLDivElement | null)[]): LandscapePlugin {
  const plans = new WeakMap<FrameContext, Plan>()
  return {
    beforeMeasure(frame, origin) {
      const plan: Plan = { pinned: false, edges: [] }
      plans.set(frame, plan)
      for (const field of host.querySelectorAll('.ls-sticky')) {
        const rect = field.getBoundingClientRect()
        if (rect.bottom <= 0 || rect.top >= innerHeight) continue
        if (rect.top <= 0 && rect.bottom >= innerHeight) {
          plan.pinned = true
          return
        }
        const css = getComputedStyle(field)
        const top = parseFloat(css.getPropertyValue('--neui-sticky-top'))
        const bottom = innerHeight - parseFloat(css.getPropertyValue('--neui-sticky-bottom'))
        const radius = Math.ceil(parseFloat(css.borderTopRightRadius))
        // The contour releases as a capsule once the native controls meet.
        const start = rect.top < top && rect.bottom > top + 2 * radius && parseFloat(css.getPropertyValue('--ls-sticky-top')) >= top
        const end = rect.bottom > bottom && rect.top < bottom - 2 * radius &&
          parseFloat(css.getPropertyValue('--ls-sticky-bottom')) >= innerHeight - bottom
        if (start && end) {
          plan.pinned = true
          return
        }
        if (!start && !end) continue
        const index = start ? 0 : 1
        const clip = caps[index]
        if (!clip) continue
        const edge = Math.round(start ? top : bottom)
        const available = Math.floor(start ? rect.bottom - edge : edge - rect.top)
        // Cut on a straight wall, leaving the opposite corner in the moving bitmap.
        const depth = Math.min(available - radius, radius + bleed)
        const travel = Math.min(bleed, start ? edge - rect.top : rect.bottom - edge)
        const seam = edge + (start ? depth : -depth)
        plan.edges[index] = {
          clip, cut: seam - origin.top, depth, radius, lower: end,
          y: scrollY + (start ? edge - padding - travel : seam),
          height: depth + padding + travel,
          inset: (start ? edge : document.documentElement.clientHeight - edge) - padding,
        }
      }
    },
    afterRender({ frame }) {
      const plan = plans.get(frame)
      if (!plan) return
      const layer = frame.canvas
      layer.classList.toggle('digest-pinned', plan.pinned)
      const cuts = [0, 0]
      caps.forEach((clip, index) => {
        if (!clip) return
        const edge = plan.edges[index]
        clip.hidden = plan.pinned || !edge || !paint(frame, edge)
        if (!clip.hidden && edge) {
          const y = edge.cut
          cuts[index] = index ? frame.bounds.height - y : y
        }
      })
      const crop = cuts.some(Boolean) ? 'inset(' + cuts[0] + 'px 0px ' + cuts[1] + 'px)' : ''
      if (layer.style.clipPath !== crop) layer.style.clipPath = crop
    },
  }
}

interface Plan {
  pinned: boolean
  edges: Edge[]
}

interface Edge {
  clip: HTMLDivElement
  lower: boolean
  cut: number
  y: number
  height: number
  inset: number
  radius: number
  depth: number
}

const padding = 12
const bleed = 96

function paint({ canvas, bounds }: FrameContext, edge: Edge) {
  const { clip, lower, depth, cut } = edge
  const holder = clip.firstElementChild as HTMLElement
  const strip = holder.firstElementChild as HTMLCanvasElement
  const ctx = strip.getContext('2d')
  if (!ctx || !bounds.height) return false
  const scale = canvas.height / bounds.height
  const size = depth + padding
  const line = Math.round(cut * scale)
  const rows = Math.round(size * scale)
  const extra = Math.round(bleed * scale)
  if (strip.width !== canvas.width) strip.width = canvas.width
  if (strip.height !== rows + extra) strip.height = rows + extra
  ctx.clearRect(0, 0, strip.width, strip.height)
  ctx.drawImage(canvas, 0, lower ? line : line - rows, canvas.width, rows, 0, lower ? extra : 0, strip.width, rows)
  // Extend only the last scanline when scrolling opens the straight section.
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(strip, 0, lower ? extra : rows - 1, strip.width, 1, 0, lower ? 0 : rows, strip.width, extra)
  clip.style.top = edge.y + 'px'
  clip.style.height = edge.height + 'px'
  holder.style[lower ? 'bottom' : 'top'] = edge.inset + 'px'
  holder.style.height = edge.radius + padding + 'px'
  strip.style.height = size + bleed + 'px'
  return true
}
