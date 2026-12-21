import { createElement as h, useLayoutEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { observe } from '../../packages/landscape/src/observer.js'
import { config } from 'virtual:landscape'
export const tick = () => new Promise((r) => requestAnimationFrame(r))
export function stats(v) {
  const sorted = [...v].sort((a, b) => a - b)
  const q = (p) => sorted[Math.ceil(p * v.length) - 1].toFixed(2)
  return 'p50 ' + q(0.5) + '  ·  p95 ' + q(0.95) + ' ms'
}
export async function compare(progress) {
  const results = []
  for (const mode of ['Observer', 'React', 'React', 'Observer']) {
    const host = document.createElement('div')
    host.style.cssText =
      'position:fixed;left:-2000px;top:0;width:800px;contain:strict;height:800px;display:grid;grid-template-columns:repeat(40,1fr)'
    document.body.append(host)
    const app = createRoot(host)
    let reads = 0,
      checksum = 0
    function read(el) {
      const s = getComputedStyle(el)
      checksum +=
        parseFloat(s.getPropertyValue('--ls-width')) +
        el.getBoundingClientRect().width +
        parseFloat(s.borderTopLeftRadius)
      reads++
    }
    const tracker = mode === 'Observer' ? observe(host, config.marker, () => {}) : null
    function Item({ style }) {
      const ref = useRef(null)
      useLayoutEffect(() => {
        read(ref.current)
      })
      return h('div', { ref, style, className: config.marker })
    }
    try {
      for (let i = 0; i < 35; i++) {
        progress(mode + '　' + (i + 1) + ' / 35', 1 + (i % 5) + 'px')
        await tick()
        reads = 0
        checksum = 0
        const width = 1 + (i % 5) + 'px'
        const start = performance.now()
        flushSync(() =>
          app.render(
            Array.from({ length: 1000 }, (_, j) =>
              h(tracker ? 'div' : Item, {
                key: j,
                className: config.marker,
                style: { '--ls-width': width, borderRadius: ((j + i) % 7) + 'px' },
              }),
            ),
          ),
        )
        await Promise.resolve()
        if (tracker) tracker.nodes.forEach(read)
        const ms = performance.now() - start
        if (reads !== 1000 || !Number.isFinite(checksum)) throw Error('DOM read mismatch ' + reads)
        if (i >= 5) results.push({ mode, ms, width, checksum, reads })
      }
    } finally {
      tracker?.dispose()
      app.unmount()
      host.remove()
    }
  }
  for (let i = 0; i < 30; i++) if (results[i].checksum !== results[30 + i].checksum) throw Error('Unequal fixtures')
  return results
}
