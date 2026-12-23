/**
 * Installs one delegated right-swipe recognizer per document. Releasing after
 * travelling the full width of the action invokes its native click. Each owner
 * should call its returned disposer when finished.
 */
export function listenForSwipe(doc: Document): () => void {
  let registration = registrations.get(doc)
  if (!registration) {
    registration = { owners: 0, dispose: install(doc) }
    registrations.set(doc, registration)
  }
  registration.owners++
  let active = true
  return () => {
    if (!active) return
    active = false
    if (--registration.owners === 0) {
      registration.dispose()
      registrations.delete(doc)
    }
  }
}

const registrations = new WeakMap<Document, { owners: number; dispose: () => void }>()

function install(doc: Document) {
  const view = doc.defaultView
  if (!view) return () => {}
  const lifetime = new view.AbortController()
  const capture = { capture: true, signal: lifetime.signal }
  let cancel: (() => void) | undefined
  let suppress: number | undefined
  const rowFor = (event: Event) => event.composedPath().find(
    (node): node is HTMLElement => node instanceof view.HTMLElement && node.matches('.neui-swipe-right'),
  )
  const actionFor = (row: HTMLElement) => row.querySelector<HTMLButtonElement>(':scope > button.neui-swipe-action')
  const measure = (row: HTMLElement, action: HTMLButtonElement) => {
    const width = action.offsetWidth
    row.style.setProperty('--neui-swipe-travel', width + 'px')
    return width
  }
  doc.addEventListener('focusin', event => {
    const row = rowFor(event)
    const action = row && actionFor(row)
    if (row && action) measure(row, action)
  }, capture)
  doc.addEventListener('click', event => {
    // The compatibility click may land on the underlying control after removal.
    // Keyboard activation and the explicit action.click() must still go through.
    if (suppress === undefined || !event.detail ||
      ('pointerId' in event && event.pointerId !== suppress)) return
    suppress = undefined
    event.preventDefault()
    event.stopImmediatePropagation()
  }, capture)
  doc.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return
    cancel?.()
    suppress = undefined
    const row = rowFor(event)
    if (!row || event.defaultPrevented || event.composedPath().some(node =>
      node instanceof view.Element && node.matches(':disabled,[inert],[aria-disabled=true]'))) return
    const action = actionFor(row)
    if (!action || action.matches(':disabled,[aria-disabled=true]')) return
    const width = measure(row, action)
    if (!width) return

    const initial = row.dataset.neuiSwipeOpen === 'true'
      ? Number(view.getComputedStyle(row).getPropertyValue('--neui-swipe-progress')) * width : 0
    const { pointerId: id, clientX: x, clientY: y } = event
    const listeners = new view.AbortController()
    const options = { capture: true, signal: listeners.signal }
    let dragging = false
    const stop = () => {
      listeners.abort()
      if (row.hasPointerCapture?.(id)) row.releasePointerCapture(id)
      row.removeAttribute('data-neui-swiping')
      row.style.removeProperty('--neui-swipe-progress')
      row.style.removeProperty('--neui-swipe-tension')
      cancel = undefined
    }
    cancel = stop
    const track = (e: PointerEvent) => {
      const dx = e.clientX - x, dy = e.clientY - y
      if (!dragging) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return false
        if (Math.abs(dx) <= Math.abs(dy) || (dx < 0 && !initial)) {
          suppress = id
          stop()
          return false
        }
        dragging = true
        row.setAttribute('data-neui-swiping', '')
        if (row.isConnected && row.setPointerCapture && e.type === 'pointermove') {
          try { row.setPointerCapture(id) } catch (error) {
            // A synthetic or already cancelled pointer has no capture target.
            if (!(error instanceof view.DOMException && error.name === 'NotFoundError')) throw error
          }
        }
      }
      const distance = initial + dx
      const progress = Math.max(0, Math.min(1, distance / width))
      const tension = -Math.expm1(-Math.max(0, distance - width) / 32)
      row.style.setProperty('--neui-swipe-progress', String(progress))
      row.style.setProperty('--neui-swipe-tension', String(tension))
      return progress === 1 && dx > 0
    }
    view.addEventListener('pointermove', e => { if (e.pointerId === id) track(e) }, options)
    view.addEventListener('pointerup', e => {
      if (e.pointerId !== id) return
      const armed = track(e)
      if (dragging) suppress = id
      stop()
      if (armed && row.isConnected && action.parentElement === row &&
        !action.matches(':disabled') && !action.closest('[inert],[aria-disabled=true]')) action.click()
    }, options)
    const interrupt = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      suppress = id
      stop()
    }
    view.addEventListener('pointercancel', interrupt, options)
    // Transferring implicit touch capture from the label to the row is intentional.
    row.addEventListener('lostpointercapture', e => { if (e.target === row) interrupt(e) }, options)
    view.addEventListener('blur', stop, { signal: listeners.signal })
    view.addEventListener('pagehide', stop, options)
    view.addEventListener('keydown', e => { if (e.key === 'Escape') interrupt(event) }, options)
  }, { signal: lifetime.signal })
  return () => {
    cancel?.()
    lifetime.abort()
  }
}
