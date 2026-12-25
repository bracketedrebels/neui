import type { Frame } from '@neui-tools/landscape'

/** Sample page callbacks and scene submissions separately, only in the opt-in form preview. */
export function measureForm(host: HTMLElement, panel: HTMLElement, mode: string) {
  const nav = host.querySelector('.digest-nav')!
  const results = new Map<string, Sample>()
  let renderer = ''
  let submissions = 0
  let previous = performance.now()
  let previousCount = 0
  let y = scrollY
  let action = ''
  let start = 0
  let raf = 0
  let lastMotion = -Infinity
  let dirty = true

  function report() {
    const lines = [renderer + ' ' + mode + ' · FPS стр/сцена · пик · ≥50 мс']
    for (const [label, { count, drawn, elapsed, peak, slow }] of results) {
      const rate = (n: number) => (1000 * n / elapsed).toFixed(1)
      lines.push(label + ' ' + rate(count) + '/' + rate(drawn) + ' · ' + Math.round(peak) + ' мс · ' + slow + '/' + count)
    }
    panel.textContent = lines.join('\n')
    dirty = false
  }

  function toggle(event: MouseEvent) {
    if (!(event.target instanceof Element)) return
    const button = event.target.closest('button[aria-expanded]')
    if (!button?.closest('.neui-ridge')) return
    action = button.getAttribute('aria-expanded') === 'true' ? 'Свернуть' : 'Раскрыть'
    results.delete(action)
    start = previous = performance.now()
    previousCount = submissions
  }

  function tick() {
    const now = performance.now()
    const offset = scrollY
    const moved = offset !== y
    // A slow fling can repeat the same rounded scroll offset for a few frames.
    const quiet = previous - lastMotion >= 150
    if (moved && quiet && !action) {
      results.delete('Шапка')
      results.delete('Ниже')
    }
    if (action || moved) {
      const label = action || (nav.getBoundingClientRect().bottom > 0 ? 'Шапка' : 'Ниже')
      const sample = results.get(label) ?? { count: 0, drawn: 0, elapsed: 0, peak: 0, slow: 0 }
      sample.count++
      if (now - previous >= 50) sample.slow++
      sample.drawn += submissions - previousCount
      sample.elapsed += now - previous
      sample.peak = Math.max(sample.peak, now - previous)
      results.set(label, sample)
      dirty = true
      if (action && now - start >= 500) action = ''
    }
    // Avoid changing text during the measured interaction.
    if (moved) lastMotion = now
    else if (!action && quiet && dirty) report()
    previous = now
    previousCount = submissions
    y = offset
    raf = requestAnimationFrame(tick)
  }

  host.addEventListener('click', toggle, true)
  raf = requestAnimationFrame(tick)
  return {
    onFrame(frame: Frame) {
      if (frame.renderer !== renderer) dirty = true
      renderer = frame.renderer
      submissions++
    },
    dispose() {
      cancelAnimationFrame(raf)
      host.removeEventListener('click', toggle, true)
    },
  }
}

type Sample = { count: number, drawn: number, elapsed: number, peak: number; slow: number }
