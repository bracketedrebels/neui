import { normalizeOptions } from './options.js'

// Share owners across duplicate bundles and Vite HMR. Registered CSS properties live for the document lifetime.
const registryKey = Symbol.for('@neui-tools/focus-tracker/v1')
const fields = ['x', 'y', 'width', 'height', 'tracker-x', 'tracker-y', 'tracker-width', 'tracker-height']

function focusedPath(doc) {
  let node = doc.activeElement
  while (node?.shadowRoot?.activeElement) node = node.shadowRoot.activeElement
  const path = []
  while (node) {
    path.push(node)
    node = node.assignedSlot || node.parentNode || node.host
  }
  return path
}

function install(doc, { trackerClass, trackableClass, prefix }) {
  const win = doc.defaultView
  const names = fields.map(field => prefix + '-' + field)
  const active = prefix + '-active'
  let target, listeners, resize, mutations, frame, disposed = false
  let ancestors = [], receivers = [], focusRoots = [], observedPath = []
  let moving = [], motionDirty = false
  const positions = new Map()
  const snapshots = new WeakMap()

  function schedule() {
    if (target && frame === undefined) frame = win.requestAnimationFrame(measure)
  }

  // A tight intersection root detects a layout shift even when size and visibility stay constant.
  // Reuse the rect from the read phase. Initial observer notifications do not schedule another frame.
  function watchPosition(node, rect, viewport) {
    const previous = positions.get(node)
    const bounds = [rect.x, rect.y, rect.width, rect.height, ...viewport]
    if (previous && bounds.every((value, i) => value === previous.bounds[i])) return
    previous?.observer.disconnect()
    const margin = [-rect.top, rect.right - viewport[0], rect.bottom - viewport[1], -rect.left]
    const observer = new win.IntersectionObserver(entries => {
      const current = entries.at(-1).boundingClientRect
      if (current.x !== rect.x || current.y !== rect.y || current.width !== rect.width || current.height !== rect.height) schedule()
    }, { rootMargin: margin.map(value => Math.ceil(value) + 'px').join(' '), threshold: [0, 0.999999, 1] })
    positions.set(node, { bounds, observer })
    observer.observe(node)
  }

  function measure() {
    frame = undefined
    if (!target) return
    if (motionDirty) {
      moving = transformAnimations()
      motionDirty = false
    }
    const viewport = [doc.documentElement.clientWidth, doc.documentElement.clientHeight]
    const source = target.getBoundingClientRect()
    const boxes = receivers.map(node => node.getBoundingClientRect())
    watchPosition(target, source, viewport)
    receivers.forEach((node, i) => {
      const box = boxes[i]
      watchPosition(node, box, viewport)
      const values = [source.x - box.x, source.y - box.y, source.width, source.height, box.x, box.y, box.width, box.height]
      const last = snapshots.get(node)
      values.forEach((value, index) => {
        if (value !== last?.[index]) node.style.setProperty(names[index], value + 'px')
      })
      snapshots.set(node, values)
      if (node.style.getPropertyValue(active) !== '1') node.style.setProperty(active, '1')
    })
    moving = moving.filter(animation => animation.playState === 'running' || animation.pending)
    if (moving.length) schedule()
  }

  // Follow transforms during actual motion, including animations already running at focus time.
  function transformAnimations() {
    return ancestors.flatMap(node => node.getAnimations()).filter(animation => {
      const frames = animation.effect?.getKeyframes?.() ?? []
      return frames.some(key => ['transform', 'translate', 'rotate', 'scale', 'offsetDistance', 'offsetPath', 'perspective'].some(prop => prop in key))
    })
  }

  function syncMotion() {
    motionDirty = true
    schedule()
  }

  function stopGeometry() {
    listeners?.abort()
    mutations?.disconnect()
    resize?.disconnect()
    for (const { observer } of positions.values()) observer.disconnect()
    positions.clear()
    if (frame !== undefined) win.cancelAnimationFrame(frame)
    frame = undefined
    moving = []
  }

  function startGeometry() {
    listeners = new win.AbortController()
    const events = { signal: listeners.signal, capture: true, passive: true }
    for (const root of [doc, ...focusRoots]) {
      root.addEventListener('scroll', event => {
        if (event.target === doc || ancestors.includes(event.target)) schedule()
      }, events)
      for (const name of ['transitionrun', 'animationstart', 'animationiteration', 'animationend', 'transitionend', 'transitioncancel', 'animationcancel']) {
        root.addEventListener(name, event => { if (ancestors.includes(event.target)) syncMotion() }, events)
      }
    }
    win.addEventListener('resize', schedule, events)
    win.visualViewport?.addEventListener('resize', schedule, events)
    win.visualViewport?.addEventListener('scroll', schedule, events)
    resize = new win.ResizeObserver(schedule)
    mutations = new win.MutationObserver(refresh)
  }

  function observePath(path) {
    mutations.disconnect()
    observedPath = path
    for (const node of path) {
      mutations.observe(node, { childList: true, attributes: node.nodeType === 1, attributeFilter: node.nodeType === 1 ? ['class', 'slot', 'name'] : undefined })
    }
  }

  function samePath(a, b) { return a.length === b.length && a.every((node, i) => node === b[i]) }

  function sync(path) {
    if (disposed) return
    const roots = path.filter(node => node.nodeType === 11 && node.host)
    // Focus changes inside an open shadow tree can be retargeted away at the document.
    for (const root of focusRoots) if (!roots.includes(root)) listenFocus(root, false)
    for (const root of roots) if (!focusRoots.includes(root)) listenFocus(root, true)
    const rootsChanged = !samePath(focusRoots, roots)
    focusRoots = roots
    const elements = path.filter(node => node.nodeType === 1)
    const index = elements.findIndex(node => node.classList.contains(trackableClass))
    const branch = index < 0 ? [] : elements.slice(index)
    const next = branch.slice(1).filter(node => node.classList.contains(trackerClass) && node.style)
    if (!next.length) {
      if (target) stopGeometry()
      for (const node of receivers) node.style.setProperty(active, '0')
      target = undefined
      ancestors = receivers = observedPath = []
      return
    }

    const nodes = path.filter(node => node.nodeType)
    const changed = !samePath(ancestors, branch) || !samePath(receivers, next)
    if (!changed && !rootsChanged) {
      if (!samePath(observedPath, nodes)) observePath(nodes)
      return
    }
    const previous = target && !rootsChanged ? [target, ...receivers] : []
    if (rootsChanged && target) stopGeometry()
    if (!previous.length) startGeometry()
    const watched = [branch[0], ...next]
    for (const node of previous) {
      if (watched.includes(node)) continue
      resize.unobserve(node)
      positions.get(node)?.observer.disconnect()
      positions.delete(node)
    }
    for (const node of watched) if (!previous.includes(node)) resize.observe(node, { box: 'border-box' })
    for (const node of receivers) if (!next.includes(node)) node.style.setProperty(active, '0')
    target = branch[0]
    ancestors = branch
    receivers = next
    observePath(nodes)
    syncMotion()
  }

  function refresh() {
    if (disposed) return
    sync(doc.hasFocus() ? focusedPath(doc) : [])
    if (target) syncMotion()
  }

  function onFocus(event) { sync(event.composedPath()) }
  function onBlur() {
    // Let the matching focus event switch branches first, preserving shared receivers.
    win.queueMicrotask(() => { if (!disposed) sync(doc.hasFocus() ? focusedPath(doc) : []) })
  }
  function listenFocus(node, enable) {
    const method = enable ? 'addEventListener' : 'removeEventListener'
    node[method]('focus', onFocus, true)
    node[method]('blur', onBlur, true)
  }
  listenFocus(doc, true)
  win.addEventListener('blur', onBlur)
  win.addEventListener('focus', refresh)
  refresh()
  return {
    refresh,
    dispose() {
      sync([])
      disposed = true
      listenFocus(doc, false)
      win.removeEventListener('focus', refresh)
      win.removeEventListener('blur', onBlur)
    },
  }
}

export function mountFocusTracker(doc, options) {
  const config = normalizeOptions(options)
  const registry = doc[registryKey] ??= { byPrefix: new Map(), properties: new Set() }
  const { byPrefix, properties } = registry
  let entry = byPrefix.get(config.prefix)
  if (!entry) {
    for (const field of [...fields, 'active']) {
      const name = config.prefix + '-' + field
      if (properties.has(name)) continue
      const flag = field === 'active'
      doc.defaultView.CSS.registerProperty({ name, syntax: flag ? '<number>' : '<length>', initialValue: flag ? '0' : '0px', inherits: false })
      properties.add(name)
    }
    entry = { ...install(doc, config), config, owners: 0 }
    byPrefix.set(config.prefix, entry)
  } else if (entry.config.trackableClass !== config.trackableClass || entry.config.trackerClass !== config.trackerClass) {
    throw new Error('Focus Tracker already uses this prefix with different markers')
  }
  entry.owners++
  let released = false
  return {
    refresh() { if (!released) entry.refresh() },
    dispose() {
      if (released) return
      released = true
      if (--entry.owners === 0) {
        entry.dispose()
        byPrefix.delete(config.prefix)
      }
    },
  }
}
