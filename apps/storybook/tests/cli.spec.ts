import { expect, test } from '@playwright/test'

test('opens the CLI guide and discloses the package installation strategy', async ({ page }) => {
  await page.goto('./?path=/docs/utilities-leaving--docs')
  await page.getByRole('link', { name: 'CLI', exact: true }).click()
  await expect(page).toHaveTitle('CLI · NEUI')
  await expect(page.getByRole('heading', { level: 1, name: 'CLI' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'CLI', exact: true })).toHaveAttribute('aria-current', 'page')
  await page.getByText('Where do the installation steps come from?', { exact: true }).click()
  await expect(page.locator('details[open]')).toContainText('@neui-tools/landscape/tailwind.css')
})

test('all indexed package guides share navigation and put installation before the example on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const index = await (await page.request.get('./index.json')).json()
  const entries = Object.values(index.entries).filter((entry: any) => entry.type === 'docs' && entry.title.startsWith('Utilities/')) as { id: string; title: string }[]
  for (const entry of entries) {
    await page.goto('./?path=/docs/' + entry.id)
    const nav = page.getByRole('navigation', { name: 'Package guides' })
    await expect(nav.getByRole('link')).toHaveCount(entries.length)
    await expect(nav.getByRole('link', { name: entry.title.slice(10), exact: true })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(/Installation/)
    await expect(page.getByRole('link', { name: 'NEUI on GitHub' })).toBeVisible()
  }
})

test('the reference layout pairs code with prose and exposes working section links', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./?path=/docs/utilities-focus-tracker--docs')
  const sections = page.getByRole('navigation', { name: 'On this page' })
  await sections.getByRole('link', { name: 'Demo', exact: true }).click()
  await expect(page).toHaveURL(/#demo$/)
  const pair = page.locator('.guide-pair').first()
  const beside = () => pair.evaluate(node => {
    const [text, code] = Array.from(node.children, child => child.getBoundingClientRect())
    return code.left >= text.right
  })
  expect(await beside()).toBe(true)
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await beside()).toBe(false)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
