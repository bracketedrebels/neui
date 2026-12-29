/** Snapshot the document once and bind homogeneous motion to a fixed viewport canvas. */
export function referenceFrame(canvas) {
  const doc = canvas.ownerDocument
  const win = doc.defaultView
  const root = doc.scrollingElement
  const initial = canvas.style.transform
  const origin = canvas.style.transformOrigin
  let spanTrack
  const stopSpan = () => {
    if (!spanTrack) return
    spanTrack.animation.cancel()
    spanTrack = undefined
    canvas.style.transformOrigin = origin
  }
  const tracks = new Map()
  const timelines = {}
  let failed = !root || !win.ScrollTimeline || !win.Animation || !('rangeEnd' in win.Animation.prototype)
  const reset = () => {
    stopSpan()
    for (const track of tracks.values()) track.animation.cancel()
    tracks.clear()
    if (canvas.style.transform !== initial) canvas.style.transform = initial
  }
  const extent = axis => axis === 'x' ? canvas.clientWidth ?? root.clientWidth : canvas.clientHeight ?? root.clientHeight
  // Keep the submitted pixels as the source, even across several resizes without a draw.
  function project(info, source, size) {
    const { axis, timeline, sign, range } = info
    const { span, start, end, first, length } = source
    const { min, speed } = span
    const max = span.max + (size - source.size)
    const unit = Math.min(max - min, end - start)
    if (unit <= 0 || !size) return reset()
    const key = [axis, sign, range, start, end, min, max, speed].join('/')
    if (spanTrack?.key !== key) {
      const frames = spanFrames(info, { min, max, speed }, start, end, unit)
      if (spanTrack?.animation.timeline === timeline && spanTrack.animation.effect?.setKeyframes) {
        spanTrack.animation.effect.setKeyframes(frames)
        spanTrack.key = key
      } else {
        stopSpan()
        const animation = canvas.animate(frames, { timeline, fill: 'both', easing: 'linear' })
        spanTrack = { key, axis, animation }
        if (animation.timeline !== timeline) throw Error('Unsupported timeline')
        canvas.style.transformOrigin = '0px 0px'
      }
    }
    spanTrack.source = source
    // CSS has already fitted the old bitmap to the new canvas box.
    const ratio = size / source.size
    const suffix = axis.toUpperCase()
    const inverse = 'scale' + suffix + '(' + unit / (length * ratio) + ') translate' + suffix + '(' + -first * ratio + 'px)'
    if (canvas.style.transform !== inverse) canvas.style.transform = inverse
  }
  return {
    resize() {
      if (!spanTrack) return
      const { axis, source } = spanTrack
      const { axes } = this.capture()
      if (axes.length !== 1 || axes[0].axis !== axis) return reset()
      try {
        project(axes[0], source, extent(axis))
      } catch {
        failed = true
        reset()
      }
    },
    capture() {
      const measured = { x: win.scrollX, y: win.scrollY }
      const axes = []
      if (!failed) {
        const style = win.getComputedStyle(root)
        const vertical = style.writingMode !== 'horizontal-tb'
        const rtl = style.direction === 'rtl'
        const add = (axis, range, reverse) => {
          if (range <= 0) return
          const timeline = timelines[axis] ??= new win.ScrollTimeline({ source: root, axis })
          axes.push({ axis, range, sign: reverse ? -1 : 1, timeline })
        }
        try {
          add('x', root.scrollWidth - root.clientWidth, vertical ? style.writingMode.endsWith('-rl') : rtl)
          add('y', root.scrollHeight - root.clientHeight, vertical && rtl !== (style.writingMode === 'sideways-lr'))
        } catch {
          axes.length = 0
          failed = true
        }
      }
      return { measured, axes }
    },
    present({ axes, measured }, items) {
      if (failed || !items.length || !axes.length) return reset()
      const anchor = []
      try {
        const info = axes[0]
        const axis = info.axis
        const span = axes.length === 1 && items.length === 1 && !items[0].independent?.[axis] && items[0].spans?.[axis]
        if (span && span.speed && span.end > span.start) {
          if (tracks.size) reset()
          const first = Math.max(span.start, span.min)
          const length = Math.min(span.end, span.max) - first
          if (length <= 0) return reset()
          const size = extent(axis)
          return project(info, {
            span, size, first, length,
            start: span.start + measured[axis] * span.speed,
            end: span.end + measured[axis] * span.speed,
          }, size)
        }
        stopSpan()
        for (const axis of ['x', 'y']) {
          const info = axes.find(a => a.axis === axis)
          const factor = info ? commonMotion(items, axis) : 0
          const prior = tracks.get(axis)
          if (prior && (!factor || prior.factor !== factor || prior.range !== info.range || prior.sign !== info.sign)) {
            prior.animation.cancel()
            tracks.delete(axis)
          }
          if (!factor) continue
          const translate = n => 'translate' + axis.toUpperCase() + '(' + n + 'px)'
          if (!tracks.has(axis)) {
            const { range, sign, timeline } = info
            const frames = [0, -sign * range * factor].map(n => ({ transform: translate(n) }))
            const animation = canvas.animate(frames, { timeline, fill: 'both', composite: 'add', easing: 'linear' })
            tracks.set(axis, { range, sign, factor, animation })
            if (animation.timeline !== timeline) throw Error('Unsupported timeline')
          }
          anchor.push(translate(measured[axis] * factor))
        }
        const transform = anchor.join(' ') || initial
        if (canvas.style.transform !== transform) canvas.style.transform = transform
      } catch {
        failed = true
        reset()
      }
    },
    dispose: reset,
  }
}

/** Resolve physical coefficients before plugins see geometry. Input bounds already include native scrolling. */
export function attach(shape, read, measured) {
  const attachment = coefficients(shape, read, 'attachment', world)
  const dx = attachment.x * measured.x, dy = attachment.y * measured.y
  const result = { ...shape, attachment }
  if (dx || dy) {
    const b = shape.bounds
    result.bounds = { ...b, left: b.left + dx, top: b.top + dy }
    const m = shape.matrix
    if (m) result.matrix = { a: m.a, b: m.b, c: m.c, d: m.d, e: m.e + dx, f: m.f + dy }
  }
  return result
}

/** Inherit the contour motion unless a light has its own reference frame. */
export function attachLights(item, shape, read, measured) {
  item.attachment = shape.attachment ?? world
  item.deforms = shape.deforms
  item.spans = shape.spans
  for (const [i, lamp] of item.lamps.entries()) {
    if (!lamp.power) continue
    const light = coefficients(shape, read, 'lamp-' + (i + 1) + '-attachment', item.attachment)
    for (const axis of ['x', 'y']) {
      const delta = light[axis] - item.attachment[axis]
      if (!delta) continue
      item.independent ??= {}
      item.independent[axis] = true
      lamp.shift ??= { x: 0, y: 0 }
      lamp.shift[axis] = measured[axis] * delta
    }
  }
}

const world = { x: 0, y: 0 }

function coefficients(shape, read, prefix, parent) {
  const vertical = shape.writingMode && shape.writingMode !== 'horizontal-tb'
  const all = number(read(prefix))
  const block = number(read(prefix + '-block')) ?? all
  const inline = number(read(prefix + '-inline')) ?? all
  return { x: (vertical ? block : inline) ?? parent.x, y: (vertical ? inline : block) ?? parent.y }
}

function number(value) {
  return value && Number.isFinite(+value) ? +value : undefined
}

function commonMotion(items, axis) {
  const value = items[0].attachment[axis]
  for (const item of items) {
    if (item.attachment[axis] !== value || item.deforms?.[axis] || item.independent?.[axis]) return 0
  }
  return 1 - value
}

// Both endpoints are piecewise linear in scroll space. Reuse these absolute
// keyframes for the entire journey, including a reversal with a held frame.
function spanFrames({ axis, sign, range }, { min, max, speed }, start, end, unit) {
  const stops = new Set([0, range])
  for (const edge of [start, end]) for (const limit of [min, max]) {
    const position = (edge - limit) / (speed * sign)
    if (position > 0 && position < range) stops.add(position)
  }
  return [...stops].sort((a, b) => a - b).map(position => {
    const delta = position * sign * speed
    const clamp = value => Math.min(max, Math.max(min, value - delta))
    const first = clamp(start)
    const scale = (clamp(end) - first) / unit
    return {
      offset: position / range,
      translate: axis === 'y' ? '0px ' + first + 'px' : first + 'px 0px',
      scale: axis === 'y' ? '1 ' + scale : scale + ' 1',
    }
  })
}
