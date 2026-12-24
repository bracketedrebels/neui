import { expect, test } from '@playwright/test'

const url = './iframe.html?id=utilities-kit--form&viewMode=story'
test.use({ viewport: { width: 390, height: 844 } })

test('the last submitted canvas follows the document while the next animation callback is held', async ({ page }) => {
  await page.goto(url)
  const canvas = page.locator('canvas.digest-material')
  await expect.poll(() => canvas.evaluate((el) => el.getAnimations().length)).toBe(1)
  await page.evaluate(() => document.fonts.ready)
  const offsets = await canvas.evaluate(async (el) => {
    const field = document.querySelector('#priority')!
    const raf = window.requestAnimationFrame
    const next = () => new Promise((resolve) => raf.call(window, resolve))
    await next()
    await next()
    const first = field.getBoundingClientRect().top
    const held: FrameRequestCallback[] = []
    window.requestAnimationFrame = (cb) => held.push(cb)
    try {
      const errors = []
      for (const y of [16, 36, 12]) {
        scrollTo(0, y)
        await next()
        await next()
        errors.push(Math.abs(first + el.getBoundingClientRect().top - field.getBoundingClientRect().top))
      }
      return errors
    } finally {
      window.requestAnimationFrame = raf
      held.forEach((cb) => raf.call(window, cb))
    }
  })
  expect(Math.max(...offsets)).toBeLessThan(1)
  await expect.poll(() => canvas.evaluate((el) => Math.abs(el.getBoundingClientRect().top))).toBeLessThan(1)
  await page.locator('#projects footer button').first().press('Enter')
  await expect(page.locator('#projects .neui-catalog')).toHaveCSS('height', '8064px')
  await page.evaluate(() => scrollTo(0, 3200))
  await expect.poll(() => canvas.evaluate((el) => el.getAnimations().length)).toBe(1)
  await expect(canvas).toHaveCount(1)
  await page.evaluate(() => scrollTo(0, 0))
  await page.locator('#projects input[type=search]').press('Escape')
  await expect.poll(() => canvas.evaluate((el) => el.getAnimations().length)).toBe(1)
})

test('browsers without ScrollTimeline retain the fixed canvas', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'ScrollTimeline', { value: undefined }))
  await page.goto(url)
  const canvas = page.locator('canvas.digest-material')
  await expect(canvas).toHaveJSProperty('width', 390)
  await page.evaluate(() => scrollTo(0, 40))
  expect(await canvas.evaluate((el) => [el.getBoundingClientRect().top, el.getAnimations().length])).toEqual([0, 0])
})

test('a changing mobile scrollport preserves the caption baseline throughout the document', async ({ browser }) => {
  test.setTimeout(60_000)
  const page = await browser.newPage({ viewport: { width: 390, height: 758 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
  try {
    // Model a layout viewport that differs from the native scroll timeline.
    await page.addInitScript(() => {
      const read = Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight')!.get!
      Object.defineProperty(Element.prototype, 'clientHeight', {
        configurable: true,
        get() {
          const h = read.call(this)
          return this === document.scrollingElement ? h - 67 : h
        },
      })
      Object.defineProperty(navigator, 'gpu', { value: undefined })
    })
    await page.goto(url)
    const canvas = page.locator('canvas.digest-material')
    await expect.poll(() => canvas.evaluate(el => el.getAnimations().length)).toBe(1)
    await page.evaluate(() => document.fonts.ready)
    for (const [height, y] of [[758, 800], [825, 1350], [758, 2000], [825, 800], [758, 0]]) {
      await page.setViewportSize({ width: 390, height })
      await page.evaluate(y => scrollTo(0, y), y)
      await expect.poll(() => canvas.evaluate(el => {
        const animation = el.getAnimations()[0]
        const effect = animation.effect as KeyframeEffect
        const anchor = parseFloat(String(effect.getKeyframes()[0].translate).split(' ').at(-1)!)
        const label = [...document.querySelectorAll('.neui-caption')].find(node => {
          const top = node.getBoundingClientRect().top
          return top > 0 && top < innerHeight
        })!
        const top = label.closest('.neui-ridge')!.getBoundingClientRect().top
        const edge = top + el.getBoundingClientRect().top
        return Math.max(Math.abs(anchor - scrollY), Math.abs(edge - label.getBoundingClientRect().bottom))
      }), { timeout: 10000 }).toBeLessThan(1)
    }
  } finally {
    await page.close()
  }
})
