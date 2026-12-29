import { expect, test } from '@playwright/test'

const url = './iframe.html?id=utilities-landscape--sticky-geometry&viewMode=story'
test.use({ viewport: { width: 400, height: 740 } })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = cb => Reflect.get(window, 'pauseDraw') ? 0 : raf(cb)
    window.addEventListener('scroll', event => {
      if (Reflect.get(window, 'holdLandscapeScroll')) event.stopImmediatePropagation()
    }, true)
  })
  await page.goto(url)
  await expect(page.locator('.ls-reference output')).toContainText('ms')
})

for (const [mode, weights] of [['World', [1]], ['Viewport', [0]], ['Parallax', [0.5]], ['Mixed', [1, 0.5, 0]]] as const) {
  test('reference frames reproject during held draws in ' + mode, async ({ page }) => {
    await page.getByRole('button', { name: mode, exact: true }).click()
    const layers = page.locator('.ls-reference canvas')
    await expect.poll(() => layers.evaluateAll(nodes => nodes.map(n => n.getAnimations().length))).toEqual(weights.map(weight => weight ? 1 : 0))
    const offsets = await layers.evaluateAll(async nodes => {
      const next = () => new Promise(resolve => requestAnimationFrame(resolve))
      for (let i = 0; i < 8; i++) await next()
      const samples = []
      Reflect.set(window, 'holdLandscapeScroll', true)
      try {
        for (const y of [100, 40, 0]) {
          scrollTo(0, y)
          await next()
          await next()
          samples.push(nodes.map(n => n.getBoundingClientRect().top))
        }
      } finally {
        Reflect.set(window, 'holdLandscapeScroll', false)
      }
      return samples
    })
    for (const [i, y] of [100, 40, 0].entries()) {
      for (const [j, weight] of weights.entries()) expect(offsets[i][j]).toBeCloseTo(-weight * y, 0)
    }
  })
}

test('sticky disclosure keeps a single timeline across both limits and reversal', async ({ page }) => {
  await page.getByRole('button', { name: 'Show all 144' }).click()
  const canvas = page.locator('.ls-reference canvas')
  await expect(page.locator('.reference-row')).toHaveCount(144)
  await expect.poll(() => canvas.evaluate(el =>
    (el.getAnimations()[0]?.effect as KeyframeEffect)?.getKeyframes().some(frame => 'scale' in frame))).toBe(true)
  const errors = await canvas.evaluate(async el => {
    const section = document.querySelector('.ls-reference section')!
    const track = el.getAnimations()[0]
    const next = () => new Promise(resolve => requestAnimationFrame(resolve))
    const initial = section.getBoundingClientRect()
    const limits = [initial.top + scrollY - 12, initial.bottom + scrollY - innerHeight + 12]
    const failures: number[] = []
    const buffer = el as HTMLCanvasElement
    const originalHeight = buffer.height
    for (const limit of limits) {
      scrollTo(0, Math.round(limit))
      for (let i = 0; i < 8; i++) await next()
      if (buffer.height !== originalHeight || el.getAnimations()[0] !== track) throw Error('Timeline or buffer restarted')
      const measured = section.getBoundingClientRect()
      const a = Math.max(12, measured.top)
      const b = Math.min(innerHeight - 12, measured.bottom)
      Reflect.set(window, 'holdLandscapeScroll', true)
      try {
        for (const delta of [80, -100, 25, -40, 0]) {
          scrollTo(0, Math.round(limit) + delta)
          await next()
          await next()
          const target = section.getBoundingClientRect()
          const rect = el.getBoundingClientRect()
          const project = (y: number) => rect.top + y * rect.height / el.clientHeight
          failures.push(Math.abs(project(a) - Math.max(12, target.top)))
          failures.push(Math.abs(project(b) - Math.min(innerHeight - 12, target.bottom)))
        }
      } finally {
        Reflect.set(window, 'holdLandscapeScroll', false)
      }
    }
    scrollTo(0, 0)
    return failures
  })
  expect(Math.max(...errors)).toBeLessThan(0.5)
  await expect(canvas).toHaveCount(1)
  await page.getByRole('button', { name: 'Collapse' }).click()
  await expect(page.locator('.reference-row')).toHaveCount(3)
})

test('sticky disclosure keeps both edges on resize without a new drawing buffer', async ({ page }) => {
  await page.getByRole('button', { name: 'Show all 144' }).click()
  const canvas = page.locator('.ls-reference canvas')
  await expect.poll(() => canvas.evaluate(el =>
    (el.getAnimations()[0]?.effect as KeyframeEffect)?.getKeyframes().some(frame => 'scale' in frame))).toBe(true)
  const source = await canvas.evaluate(async el => {
    for (let i = 0; i < 8; i++) await new Promise(resolve => requestAnimationFrame(resolve))
    Reflect.set(window, 'pauseDraw', true)
    Reflect.set(window, 'track', el.getAnimations()[0])
    return {
      top: document.querySelector('.ls-reference section')!.getBoundingClientRect().top,
      height: el.clientHeight,
      buffer: (el as HTMLCanvasElement).height,
    }
  })
  for (const [height, y] of [[670, 0], [800, 70], [690, 300], [740, 0]]) {
    await page.setViewportSize({ width: 400, height })
    await page.evaluate(offset => scrollTo(0, offset), y)
    await expect.poll(() => page.evaluate(src => {
      const canvas = document.querySelector<HTMLCanvasElement>('.ls-reference canvas')!
      if (canvas.height !== src.buffer || canvas.getAnimations()[0] !== Reflect.get(window, 'track')) return Infinity
      const rect = canvas.getBoundingClientRect()
      const project = (v: number) => rect.top + v * rect.height / src.height
      const top = document.querySelector('.ls-reference header')!.getBoundingClientRect().top
      const bottom = document.querySelector('.ls-reference footer')!.getBoundingClientRect().bottom
      return Math.max(Math.abs(project(src.top) - top), Math.abs(project(src.height - 12) - bottom))
    }, source)).toBeLessThan(0.5)
  }
})
