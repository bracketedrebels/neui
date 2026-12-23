import { paint } from './frame.js'
import { icons, presets } from 'registry'

export function mount(doc) {
  const canvas = doc.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Canvas 2D unavailable')
  const active = new Map()
  let raf = 0
  function tick() {
    raf = 0
    for (const [node, parts] of active) {
      for (const [pseudo, entry] of parts) {
        try {
          if (node.isConnected && !entry.finished && update(node, pseudo, entry)) continue
        } catch {}
        node.style.removeProperty(entry.key)
        parts.delete(pseudo)
      }
      if (!parts.size) active.delete(node)
    }
    if (active.size) raf = requestAnimationFrame(tick)
  }
  function update(node, pseudo, entry) {
    const css = getComputedStyle(node, pseudo || null)
    const get = (name) => css.getPropertyValue('--icon-' + name).trim()
    const p = Number(get('progress'))
    const from = get('from')
    const to = get('to') || from
    if (!icons[from] || !icons[to] || get('motion') !== '1') return false
    const width = Math.round((parseFloat(css.width) || node.clientWidth) * devicePixelRatio)
    const height = Math.round((parseFloat(css.height) || node.clientHeight) * devicePixelRatio)
    if (!width || !height) return false
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    ctx.clearRect(0, 0, width, height)
    paint(ctx, width, height, icons, presets, from, to, get('preset'), p)
    node.style.setProperty(entry.key, 'url("' + canvas.toDataURL('image/png') + '")')
    return true
  }
  function onChange(event) {
    const node = event.target
    const pseudo = event.pseudoElement || ''
    if (!node?.style || !['', '::before', '::after'].includes(pseudo)) return
    if (event.propertyName && event.propertyName !== '--icon-progress') return
    const start = event.type === 'transitionrun' || event.type === 'animationstart'
    if (start) {
      if (
        getComputedStyle(node, pseudo || null)
          .getPropertyValue('--icon-motion')
          .trim() !== '1'
      )
        return
      if (!active.has(node)) active.set(node, new Map())
      active.get(node).set(pseudo, { key: '--neui-mask-' + (pseudo.slice(2) || 'self') })
      if (!raf) raf = requestAnimationFrame(tick)
    } else {
      const entry = active.get(node)?.get(pseudo)
      if (entry) entry.finished = true
    }
  }
  for (const type of [
    'transitionrun',
    'transitionend',
    'transitioncancel',
    'animationstart',
    'animationend',
    'animationcancel',
  ]) {
    doc.addEventListener(type, onChange, true)
  }
}
