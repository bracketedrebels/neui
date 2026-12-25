import type { FrameContext, LandscapePlugin } from '@neui-tools/landscape'

/** Present one solved scene in document space with native sticky end caps. */
export function pinMaterial(host: HTMLElement, caps: (HTMLDivElement | null)[]): LandscapePlugin & { dispose(): void } {
  const plans = new WeakMap<FrameContext, Plan>()
  const followers = new Map<HTMLElement, Follower>()
  function detach(clip: HTMLElement) {
    followers.get(clip)?.animation.cancel()
    followers.delete(clip)
  }
  return {
    dispose() {
      for (const clip of followers.keys()) detach(clip)
    },
    beforeMeasure(frame, origin) {
      const source = host.ownerDocument.scrollingElement
      const plan: Plan = {
        pinned: false, edges: [], anchor: source?.scrollTop ?? 0, extent: source?.scrollHeight ?? 0,
        bleed: Math.max(0, -origin.top),
      }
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
        const inset = parseFloat(css.getPropertyValue('--neui-sticky-bottom'))
        const bottom = innerHeight - inset
        const radius = Math.ceil(parseFloat(css.borderTopRightRadius))
        // The contour releases as a capsule once the native controls meet.
        // Compare insets directly. Subtracting fractional toolbar offsets from
        // the viewport twice can reverse the comparison at exact equality.
        const start = rect.top < top && rect.bottom > top + 2 * radius &&
          parseFloat(css.getPropertyValue('--ls-sticky-top')) >= top
        const end = rect.bottom > bottom && rect.top < bottom - 2 * radius &&
          parseFloat(css.getPropertyValue('--ls-sticky-bottom')) >= inset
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
        const depth = Math.min(available - radius, radius + plan.bleed)
        const travel = Math.min(plan.bleed, start ? edge - rect.top : rect.bottom - edge)
        const seam = edge + (start ? depth : -depth)
        plan.edges[index] = {
          clip, cut: seam - origin.top, depth, radius, lower: end,
          y: plan.anchor + (start ? edge - padding - travel : seam),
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
      const timeline = !plan.pinned && plan.edges.length && plan.bleed && plan.extent
        ? layer.getAnimations()[0]?.timeline : null
      caps.forEach((clip, index) => {
        if (!clip) return
        const edge = plan.edges[index]
        clip.hidden = !timeline || !edge || !paint(frame, edge, plan.bleed)
        if (!clip.hidden && edge && timeline) {
          const previous = followers.get(clip)
          if (previous?.animation.timeline !== timeline) detach(clip)
          followers.set(clip, follow(clip, timeline, plan, followers.get(clip)))
          const y = edge.cut
          cuts[index] = index ? frame.bounds.height - y : y
        } else detach(clip)
      })
      const crop = cuts.some(Boolean) ? 'inset(' + cuts[0] + 'px 0px ' + cuts[1] + 'px)' : ''
      if (layer.style.clipPath !== crop) layer.style.clipPath = crop
    },
  }
}

interface ScrollSample {
  anchor: number
  extent: number
  bleed: number
}

interface Follower extends ScrollSample {
  animation: Animation
}

interface Plan extends ScrollSample {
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

// Native sticky travel ends at the painted margin. Beyond it, move the clip
// with the main layer until a new frame replaces both halves of the contour.
function follow(clip: HTMLElement, timeline: AnimationTimeline, { anchor, extent, bleed }: ScrollSample, prior?: Follower) {
  if (prior && prior.anchor === anchor && prior.extent === extent && prior.bleed === bleed) return prior
  const start = Math.max(0, anchor - bleed)
  const end = Math.min(extent, anchor + bleed)
  const key = (y: number) => ({
    offset: y / extent,
    translate: '0 ' + (y - Math.max(start, Math.min(end, y))) + 'px',
  })
  const frames = [key(0), key(start), key(end), key(extent)]
  const rangeEnd = extent + 'px'
  if (prior) {
    if (extent !== prior.extent) Reflect.set(prior.animation, 'rangeEnd', rangeEnd)
    const effect = prior.animation.effect as KeyframeEffect
    effect.setKeyframes(frames)
    return { animation: prior.animation, anchor, extent, bleed }
  }
  const timing = { timeline, fill: 'both' as const, rangeEnd }
  return { animation: clip.animate(frames, timing), anchor, extent, bleed }
}

function paint({ canvas, bounds }: FrameContext, edge: Edge, bleed: number) {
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
