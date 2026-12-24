import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 390, height: 844 } })

test('a pointer press follows the sun and stays local until release', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-kit--frame&viewMode=story')
  const row = page.locator('.neui-ridge.ls-gap .neui-ripple').nth(2)
  await expect(row).toBeVisible()
  await page.locator('.neui-surface').evaluate(node => node.style.setProperty('--ls-sun-angle', '90deg'))
  const rect = (await row.boundingBox())!
  const opacity = () => row.evaluate(node => getComputedStyle(node, '::after').opacity)
  await page.mouse.move(rect.x + 82, rect.y + 20)
  await page.mouse.down()
  await expect.poll(opacity).toBe('1')
  expect(await row.evaluate(node => {
    const press = getComputedStyle(node, '::after')
    return [press.left, press.top, press.rotate, press.scale, getComputedStyle(node).scale]
  })).toEqual(['82px', '20px', '90deg', '1', 'none'])
  await page.mouse.up()
  await expect.poll(opacity).toBe('0')
  await expect(row.getByRole('checkbox')).toBeChecked()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})

test('scroll cancellation clears the press, keyboard centers it and reduced motion suppresses it', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-kit--frame&viewMode=story')
  const row = page.locator('.neui-ridge.ls-gap .neui-ripple').nth(2)
  const opacity = () => row.evaluate(node => getComputedStyle(node, '::after').opacity)
  await row.dispatchEvent('pointerdown', { pointerId: 7, button: 0, pointerType: 'touch' })
  await expect.poll(opacity).toBe('1')
  await row.dispatchEvent('pointercancel', { pointerId: 7, pointerType: 'touch' })
  expect(await opacity()).toBe('0')
  await row.getByRole('checkbox').focus()
  await page.keyboard.down('Space')
  await expect.poll(opacity).toBe('1')
  expect(await row.evaluate(node => {
    const press = getComputedStyle(node, '::after')
    return parseFloat(press.left) === node.clientWidth / 2 && parseFloat(press.top) === node.clientHeight / 2
  })).toBe(true)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(opacity).toBe('0')
  await page.keyboard.up('Space')
  await row.dispatchEvent('pointerdown', { pointerId: 8, button: 0 })
  expect(await row.evaluate(node => node.getAnimations().some(animation =>
    (animation.effect as KeyframeEffect).pseudoElement === '::after'))).toBe(false)
})
