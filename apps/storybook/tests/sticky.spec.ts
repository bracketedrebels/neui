import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 390, height: 758 } })

test('native sticky ends join both side walls before solving and release on short results', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }))
  await page.goto('./iframe.html?id=utilities-kit--sticky&viewMode=story')
  const field = page.locator('.digest-sticky')
  await expect(field.locator(':scope > label')).toHaveCount(144)
  await expect(field.locator(':scope > *')).toHaveCount(146)
  await expect(page.locator('canvas')).toHaveCount(1)
  await page.evaluate(() => document.fonts.ready)
  const footer = field.locator('footer[data-material]')
  await expect(footer).toBeVisible({ timeout: 15000 })
  const background = await footer.evaluate(node => getComputedStyle(node, '::after').backgroundImage)
  expect(background).toContain('blob:')
  const verify = async (top: boolean, bottom: boolean) => {
    await expect.poll(() => field.evaluate(async section => {
      const head = section.querySelector('header')!.getBoundingClientRect()
      const footer = section.querySelector('footer')!
      const foot = footer.getBoundingClientRect()
      const label = section.querySelector('header label')!.getBoundingClientRect()
      const layer = document.querySelector('canvas')!
      const copy = document.createElement('canvas')
      copy.width = innerWidth
      copy.height = innerHeight
      const ctx = copy.getContext('2d')!
      ctx.drawImage(layer, 0, 0, innerWidth, innerHeight)
      const tile = new Image()
      tile.src = getComputedStyle(footer, '::after').backgroundImage.slice(5, -2)
      await tile.decode()
      const x = head.right - 72
      const oldArc = ctx.getImageData(x, foot.bottom - 2, 1, 5).data.some((v, i) => i % 4 === 3 && v > 4)
      ctx.clearRect(0, foot.top, innerWidth, innerHeight)
      ctx.drawImage(tile, foot.left - 8, foot.top, foot.width + 16, foot.height + 8)
      const pixels = ctx.getImageData(0, 0, innerWidth, innerHeight).data
      const ink = (x: number, y: number) => pixels[4 * (Math.round(y) * innerWidth + Math.round(x)) + 3] > 4
      const near = [-2, -1, 0, 1, 2]
      const cross = (x: number, y: number) => near.some(d => ink(x, y + d))
      const walls = [head.left, head.right].every(x => {
        for (let y = head.bottom - 5; y < foot.top + 5; y++) {
          if (!near.some(d => ink(x + d, y))) return false
        }
        return true
      })
      return {
        top: head.top === 40, bottom: foot.bottom === innerHeight - 12, walls,
        ends: !oldArc && cross(x, head.top) && cross(x, foot.bottom),
        open: !cross(label.left + 24, head.top) && !cross(x, head.bottom) && !cross(x, foot.top),
      }
    })).toEqual({ top, bottom, walls: true, ends: true, open: true })
  }
  await verify(false, true)
  for (const y of [3200, 6600, 1800]) {
    await page.evaluate(offset => scrollTo(0, offset), y)
    await verify(true, true)
  }
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  await verify(true, false)
  // Hold all scene callbacks at the end of the document. The next 100px
  // of movement must be native, including the newly uncovered wall pixels.
  const reverse = await field.evaluate(async section => {
    const raf = window.requestAnimationFrame
    const held: FrameRequestCallback[] = []
    const footer = section.querySelector('footer')!
    const initial = footer.getBoundingClientRect()
    window.requestAnimationFrame = cb => held.push(cb)
    try {
      scrollBy(0, -450)
      await new Promise(resolve => raf.call(window, resolve))
      const current = footer.getBoundingClientRect()
      const canvas = document.querySelector('canvas')!
      const copy = document.createElement('canvas')
      copy.width = innerWidth
      copy.height = innerHeight
      const ctx = copy.getContext('2d')!
      ctx.drawImage(canvas, 0, 0, innerWidth, innerHeight)
      const walls = [current.left, current.right].every(x => {
        for (let y = initial.top; y < current.top; y++) {
          const line = ctx.getImageData(x - 2, y, 5, 1).data
          if (!line.some((value, i) => i % 4 === 3 && value > 4)) return false
        }
        return true
      })
      return [current.bottom - initial.bottom, walls, getComputedStyle(footer, '::after').backgroundImage]
    } finally {
      window.requestAnimationFrame = raf
      held.forEach(cb => raf.call(window, cb))
    }
  })
  expect(reverse).toEqual([100, true, background])
  await page.locator('#sticky-search').fill('Атлас · Поиск')
  await expect(field.locator(':scope > label')).toHaveCount(1)
  await verify(false, false)
  await field.locator(':scope > label').click()
  await expect(field.locator('output')).toContainText('3 из 144')
  await field.locator('button').click()
  await expect(field.locator('output')).toContainText('0 из 144')
})
