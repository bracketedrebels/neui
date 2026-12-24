/** Keep the two ends of a recessed frame in the same scroll layers as their controls. */
export function frameParts(node: HTMLElement) {
  const doc = node.ownerDocument
  const top = slice('top')
  const bottom = slice('bottom')
  const sides = slice('sides')
  const rails = doc.createElement('div')
  const track = doc.createElement('div')
  rails.setAttribute('data-neui-rails', '')
  rails.setAttribute('aria-hidden', 'true')
  rails.append(track)
  track.append(sides)

  function slice(part: string) {
    const canvas = doc.createElement('canvas')
    canvas.width = 0
    canvas.dataset.lsSlice = part
    canvas.setAttribute('aria-hidden', 'true')
    return canvas
  }

  function remove() {
    top.remove()
    bottom.remove()
    rails.remove()
    node.removeAttribute('data-ls-slices')
  }

  return {
    rails,
    remove,
    attach(head: HTMLElement, foot: HTMLElement, upper: number, lower: number, pad: number) {
      if (top.parentElement !== head) head.append(top)
      if (bottom.parentElement !== foot) foot.append(bottom)
      if (rails.parentElement !== node) node.append(rails)
      const cuts = [upper, lower, pad].join(' ')
      if (node.dataset.lsSlices !== cuts) node.dataset.lsSlices = cuts
    },
  }
}

/** Resolve the block size of the scrollport used by the sticky header and footer. */
export function scrollport(node: HTMLElement) {
  const doc = node.ownerDocument
  for (let parent = node.parentElement; parent && parent !== doc.scrollingElement; parent = parent.parentElement) {
    if (/^(auto|scroll|overlay|hidden)$/.test(doc.defaultView!.getComputedStyle(parent).overflowY)) return parent
  }
  return null
}
