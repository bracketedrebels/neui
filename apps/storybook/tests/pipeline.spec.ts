import { expect, test } from '@playwright/test'

test('operators cut an arc before solving and scale a fresh field on cache hits', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-landscape--frame-pipeline&viewMode=story')
  const result = page.locator('.ls-lesson output')
  const layer = page.locator('.ls-lesson canvas')
  await expect(result).toContainText('12% cut', { timeout: 15000 })
  const image = () => layer.screenshot()
  const original = await image()
  await page.getByLabel('Height multiplier').fill('0.4')
  await expect(result).toContainText('0.4× height · Field reused')
  await expect.poll(async () => (await image()).equals(original)).toBe(false)
  await page.getByLabel('Height multiplier').fill('1')
  await expect(result).toContainText('1× height · Field reused')
  await expect.poll(async () => (await image()).equals(original)).toBe(true)
  await page.getByLabel('Extra cut').fill('32')
  await expect(result).toContainText('32% cut · 1× height · Field solved')
  await expect.poll(async () => (await image()).equals(original)).toBe(false)
})
