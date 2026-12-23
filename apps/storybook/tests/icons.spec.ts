import { expect, test } from '@playwright/test'

for (const engine of ['paint', 'png', 'static']) {
  test('Icons · ' + engine, async ({ page }) => {
    const assets: string[] = []
    await page.route('**/neui-icons/*.js', (route) => {
      const name = route.request().url().split('/').pop()!
      assets.push(name)
      if ((name === 'paint.js' && engine !== 'paint') || (name === 'fallback.js' && engine === 'static'))
        return route.abort()
      return route.continue()
    })
    await page.goto('./iframe.html?id=utilities-icons--presets&viewMode=story')
    const icon = page.locator('[data-icon="Menu → Close"]')
    const toggle = page.getByRole('button', { name: 'Toggle icons' })
    await expect(icon).toBeVisible()
    if (engine === 'static') await expect.poll(() => assets).toContain('fallback.js')
    else await expect(page.locator('html')).toHaveAttribute('data-neui-icons', engine)
    await expect(icon).toHaveCSS('--icon-preset', 'navigation')
    await expect(page.locator('[data-icon="Local shift"]')).toHaveCSS('--icon-preset', 'quiet')
    const pseudo = page.locator('[data-icon="Pseudo"]')
    const mask = () => pseudo.evaluate((el) => getComputedStyle(el, '::before').maskImage)
    const original = await icon.screenshot()
    const before = await icon.evaluate((el) => getComputedStyle(el).maskImage)
    await toggle.click()
    if (engine === 'png')
      await Promise.all([
        expect(icon).toHaveCSS('mask-image', /data:image\/png/, { timeout: 1500 }),
        expect.poll(mask, { timeout: 1500 }).toContain('data:image/png'),
      ])
    if (engine === 'paint') {
      expect(before).toContain('paint(neui-icon)')
      expect(await mask()).toContain('paint(neui-icon)')
      expect(assets).not.toContain('fallback.js')
    }
    await expect(icon).toHaveCSS('--icon-progress', '1')
    if (engine !== 'paint') {
      await expect(icon).toHaveCSS('mask-image', /data:image\/svg/)
      expect(await icon.evaluate((el) => getComputedStyle(el).maskImage)).not.toBe(before)
    }
    await expect.poll(async () => (await icon.screenshot()).equals(original)).toBe(false)
    await toggle.click()
    await expect(icon).toHaveCSS('--icon-progress', '0')
    await expect(icon).toHaveCSS('mask-image', before)
  })
}

test('Icons · pending import keeps the selected SVG and reduced motion stays immediate', async ({ page }) => {
  const block = Promise.withResolvers<void>()
  await page.route('**/neui-icons/paint.js', (route) => route.abort())
  await page.route('**/neui-icons/fallback.js', async (route) => {
    await block.promise
    await route.continue()
  })
  await page.goto('./iframe.html?id=utilities-icons--presets&viewMode=story', { waitUntil: 'domcontentloaded' })
  const icon = page.locator('[data-icon="Menu → Close"]')
  const toggle = page.getByRole('button', { name: 'Toggle icons' })
  const read = () => icon.evaluate((el) => getComputedStyle(el).maskImage)
  const before = await read()
  await toggle.click()
  const after = await read()
  expect(after).toContain('data:image/svg')
  expect(after).not.toBe(before)
  block.resolve()
  await expect(page.locator('html')).toHaveAttribute('data-neui-icons', 'png')
  await expect(icon).toHaveCSS('mask-image', after)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(icon).toHaveCSS('transition-property', 'none')
  await toggle.click()
  await expect(icon).toHaveCSS('mask-image', before)
})

test('Icons · CSS selects the same collection entries for both renderers', async ({ request }) => {
  for (const file of ['paint.js', 'fallback.js']) {
    const response = await request.get('./neui-icons/' + file)
    expect(response.ok()).toBe(true)
    const source = await response.text()
    expect(source).toContain('heroicons-play-solid')
    expect(source).toContain('lucide-pause')
    expect(source).not.toContain('lucide-bike')
    expect(source).not.toContain('heroicons-home-solid')
  }
})
