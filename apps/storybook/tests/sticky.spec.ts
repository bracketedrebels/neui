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
  const footer = field.locator('footer')
  await expect(footer).toBeVisible({ timeout: 15000 })
  const background = await footer.evaluate(node => getComputedStyle(node, '::after').backgroundImage)
  expect(background).toBe('none')
  await expect(page.locator('.ls')).toHaveCount(1)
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
      const x = head.right - 72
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
        ends: cross(x, head.top) && cross(x, foot.bottom),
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
  await page.evaluate(() => scrollBy(0, -100))
  await verify(true, true)
  await page.evaluate(() => scrollTo(0, 3200))
  await verify(true, true)
  const row = field.locator(':scope > label').nth(60)
  await row.locator('input').focus()
  await expect.poll(() => field.evaluate(node => parseFloat(node.style.getPropertyValue('--ls-lamp-1-len')))).toBeGreaterThan(1)
  await page.locator('#sticky-search').fill('Атлас · Поиск')
  await expect(field.locator(':scope > label')).toHaveCount(1)
  await page.locator('#sticky-search').blur()
  await verify(false, false)
  await field.locator(':scope > label').click()
  await expect(field.locator('output')).toContainText('3 из 144')
  await field.locator('button').click()
  await expect(field.locator('output')).toContainText('0 из 144')
})
