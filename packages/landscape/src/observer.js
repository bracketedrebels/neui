export function observe(root, marker, notify, structural) {
  const selector = '.' + CSS.escape(marker),
    nodes = new Set()
  const ro = new ResizeObserver(() => notify())
  function update(el) {
    if (el.nodeType !== 1) return
    if (root.contains(el) && el.matches(selector)) {
      if (!nodes.has(el)) {
        nodes.add(el)
        ro.observe(el)
      }
    } else if (nodes.delete(el)) ro.unobserve(el)
  }
  function tree(el) {
    update(el)
    el.querySelectorAll?.(selector).forEach(update)
  }
  tree(root)
  const watcher = new MutationObserver((records) => {
    let changed = false, resized = false
    for (const r of records) {
      if (r.type === 'childList') {
        if (structural && !resized && nodes.has(r.target)) {
          const element = node => node.nodeType === 1
          resized = Array.prototype.some.call(r.addedNodes, element) || Array.prototype.some.call(r.removedNodes, element)
        }
        r.removedNodes.forEach(tree)
        r.addedNodes.forEach(tree)
      } else if (r.attributeName === 'class') update(r.target)
      changed = true
    }
    if (resized) structural()
    else if (changed) notify()
  })
  watcher.observe(root, { childList: true, subtree: true, attributes: true, characterData: true })
  return {
    nodes,
    dispose() {
      ro.disconnect()
      watcher.disconnect()
      nodes.clear()
    },
  }
}
