/** Reserve both corners when the sticky edges meet and clamp the visible contour to the section. */
export function frameLayout({ height, header, footer, tip, radius, start, end }: Measurements) {
  const minimum = Math.max(header + footer, tip + 2 * radius)
  const room = Math.max(0, height - minimum)
  const upper = Math.min(room, Math.max(0, start))
  const lower = Math.min(room - upper, Math.max(0, end))
  return { minimum, upper, lower }
}

/**
 * Vertical travel possible without bending a previously painted light. The
 * field can first move up to its sticky stop. Only a straight filament can
 * keep going from there. A pinned bend needs a new sample in either direction.
 */
export function lightTravel({ y, half, height, radius, above, below }: Travel) {
  const first = y - half - radius
  const last = height - y - half - radius
  if ((first <= 0 && above <= 0) || (last <= 0 && below <= 0)) return null
  return {
    up: Math.max(0, above) + Math.max(0, first),
    down: Math.max(0, below) + Math.max(0, last),
  }
}

/** Find the native sticky containing scrollport. Only its padding affects the CSS backdrops. */
export function scrollport(node: HTMLElement) {
  const doc = node.ownerDocument
  for (let parent = node.parentElement; parent && parent !== doc.scrollingElement; parent = parent.parentElement) {
    if (/^(auto|scroll|overlay|hidden)$/.test(doc.defaultView!.getComputedStyle(parent).overflowY)) return parent
  }
  return null
}

interface Measurements {
  height: number
  header: number
  footer: number
  tip: number
  radius: number
  start: number
  end: number
}

interface Travel {
  y: number
  half: number
  height: number
  radius: number
  above: number
  below: number
}
