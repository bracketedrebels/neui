/** Reserve both corners when the sticky edges meet and clamp the visible contour to the section. */
export function frameLayout({ height, header, footer, tip, radius, start, end }: Measurements) {
  const minimum = Math.max(header + footer, tip + 2 * radius)
  const joint = Math.max(tip + radius, Math.min(header, minimum - radius))
  const room = Math.max(0, height - minimum)
  const upper = Math.min(room, Math.max(0, start))
  const lower = Math.min(room - upper, Math.max(0, end))
  return { minimum, joint, upper, lower }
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
