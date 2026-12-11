import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
try {
  console.log('Chromium ' + browser.version() + ', headless, viewport 1280 × 720')
  for (const count of [50, 5000]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    await page.route('http://bench.local/**', async route => {
      const file = new URL(route.request().url()).pathname
      if (file === '/') return route.fulfill({ contentType: 'text/html', body: '<html><body></body></html>' })
      const body = await readFile(new URL('..' + file, import.meta.url), 'utf8')
      return route.fulfill({ contentType: 'text/javascript', body })
    })
    await page.goto('http://bench.local/')
    const result = await page.evaluate(async count => {
      const { mountFocusTracker } = await import('/index.js')
      document.body.innerHTML = '<div class="group"><div class="group" style="height:600px;overflow:auto"></div></div><button>Outside</button>'
      const group = document.querySelector('.group .group')
      group.innerHTML = '<input class="field" style="display:block">'.repeat(count)
      const inputs = group.children
      const outside = document.querySelector('button')
      const next = requestAnimationFrame.bind(window)
      const tick = () => new Promise(resolve => next(resolve))
      const reads = Element.prototype.getBoundingClientRect
      const write = CSSStyleDeclaration.prototype.setProperty
      let rects = 0, writes = 0, frames = 0, cpu = []
      Element.prototype.getBoundingClientRect = function () { rects++; return reads.call(this) }
      CSSStyleDeclaration.prototype.setProperty = function (...args) { writes++; return write.apply(this, args) }
      window.requestAnimationFrame = callback => next(timestamp => {
        frames++
        const start = performance.now()
        callback(timestamp)
        cpu.push(performance.now() - start)
      })
      const reset = () => { rects = writes = frames = 0; cpu = [] }
      const totals = () => ({ rects, writes, frames })
      const settle = async () => { for (let i = 0; i < 5; i++) await tick() }
      const focus = i => inputs[i].focus({ preventScroll: true })
      const tracker = mountFocusTracker(document, { trackerClass: 'group', trackableClass: 'field' })
      await settle()
      reset()
      for (let i = 0; i < 30; i++) { group.scrollTop = i % 2; await tick() }
      const inactiveScroll = totals()
      focus(0)
      await settle()
      reset()
      await new Promise(resolve => setTimeout(resolve, 1000))
      const stationary = totals()
      reset()
      for (let i = 0; i < 100; i++) {
        group.dispatchEvent(new Event('scroll'))
      }
      await settle()
      const burst = totals()
      reset()
      for (let i = 0; i < 60; i++) {
        group.scrollTop = 2 + i
        await tick()
      }
      await settle()
      const scrolling = { ...totals(), frameCallbackMs: stats(cpu) }
      async function switches() {
        const times = []
        for (let i = 1; i <= 120; i++) {
          const start = performance.now()
          focus(i % 20)
          times.push(performance.now() - start)
          await tick()
        }
        return times
      }
      function stats(times) {
        times.sort((a, b) => a - b)
        return { median: times[Math.floor(times.length / 2)], p95: times[Math.floor(times.length * .95)] }
      }
      reset()
      const focusMs = stats(await switches())
      const switchesWithTracker = { ...totals(), focusMs, frameCallbackMs: stats(cpu) }
      outside.focus()
      await settle()
      reset()
      group.scrollTop = 42
      await settle()
      const afterBlur = totals()
      tracker.dispose()
      await settle()
      const baselineFocusMs = stats(await switches())
      return { count, inactiveScroll, stationary, burst, scrolling, afterBlur, switchesWithTracker, baselineFocusMs }
    }, count)
    console.log(JSON.stringify(result))
    for (const phase of ['inactiveScroll', 'stationary', 'afterBlur']) assert.deepEqual(result[phase], { rects: 0, writes: 0, frames: 0 }, phase)
    assert.deepEqual(result.burst, { rects: 3, writes: 0, frames: 1 })
    await page.close()
  }
} finally {
  await browser.close()
}
