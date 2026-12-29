import { expect, test } from '@playwright/test'

test('opens the CLI guide and discloses the package installation strategy', async ({ page }) => {
  await page.goto('./?path=/docs/utilities-leaving--docs')
  await page.getByRole('link', { name: 'CLI', exact: true }).click()
  await expect(page).toHaveTitle('CLI · NEUI')
  await expect(page.getByRole('heading', { level: 1, name: 'CLI' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'CLI', exact: true })).toHaveAttribute('aria-current', 'page')
  await page.getByText('Where do the installation steps come from?', { exact: true }).click()
  await expect(page.locator('details[open]')).toContainText('@neui-tools/landscape/tailwind.css')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByText('What changes in my application?', { exact: true }).click()
  await expect(page.getByRole('table')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('all indexed guides expose installation and bottom navigation on mobile', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 844 })
  const index = await (await page.request.get('./index.json')).json()
  const entries = Object.values(index.entries).filter((entry: any) => entry.type === 'docs' && entry.title.startsWith('Utilities/')) as { id: string; title: string }[]
  expect(entries.length).toBeGreaterThan(9)
  for (const entry of entries) {
    await page.goto('./?path=/docs/' + entry.id)
    const nav = page.getByRole('navigation', { name: 'Package guides' })
    await expect(nav.locator('a[aria-current]')).toHaveCount(1)
    await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(/Installation/)
    await expect(page.getByRole('link', { name: 'NEUI on GitHub' })).toBeVisible()
    await expect(page).toHaveTitle(entry.title.slice(10) + ' · NEUI')
    const bounds = await nav.boundingBox()
    expect(bounds!.y + bounds!.height).toBeCloseTo(844, 0)
    const layout = await page.evaluate(() => {
      const width = document.documentElement.scrollWidth
      if (width <= innerWidth) return { width, overflowing: [] }
      const overflowing = Array.from(document.querySelectorAll('body *')).flatMap(element => {
        const rect = element.getBoundingClientRect()
        if (rect.right <= innerWidth + 1 || rect.width === 0) return []
        for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
          if (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(parent).overflowX)
            && parent.getBoundingClientRect().right <= innerWidth + 1) return []
        }
        return [{ tag: element.tagName, className: element.getAttribute('class'), right: Math.round(rect.right) }]
      }).slice(0, 10)
      return { width, overflowing }
    })
    expect(layout.width, entry.id + ': ' + JSON.stringify(layout.overflowing)).toBeLessThanOrEqual(390)
  }
})

test('extensions have their own guides and keep the parent selected on touch', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./?path=/docs/utilities-icons--docs')
  const root = page.getByRole('navigation', { name: 'Package guides' })
  const details = page.getByRole('navigation', { name: 'On this page' })
  await expect(root.getByRole('link', { name: 'Icons', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(root.getByRole('link', { name: 'Shift', exact: true })).toHaveCount(0)
  await details.getByRole('link', { name: 'Shift', exact: true }).click()
  await expect(page).toHaveTitle('Shift · NEUI')
  await expect(root.getByRole('link', { name: 'Icons', exact: true })).toHaveAttribute('aria-current', 'location')
  await expect(details.getByRole('link', { name: 'Shift', exact: true })).toHaveAttribute('aria-current', 'page')
  await details.getByRole('link', { name: 'Try the transition' }).click()
  await expect(page).toHaveURL(/#try-the-transition$/)
  await page.getByRole('button', { name: 'Toggle icons' }).click()
  await expect(page.getByRole('button', { name: 'Toggle icons' })).toHaveAttribute('aria-pressed', 'true')
  await details.getByRole('link', { name: '← Icons' }).click()
  await expect(page).toHaveTitle('Icons · NEUI')
  await expect(page.getByText('Local shift', { exact: true })).toHaveCount(0)
  await page.setViewportSize({ width: 1280, height: 900 })
  const desktop = page.getByRole('navigation', { name: 'Package guides' })
  await desktop.getByRole('link', { name: 'Branching', exact: true }).click()
  await expect(page).toHaveTitle('Branching · NEUI')
  await expect(desktop.getByRole('link', { name: 'Branching', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(desktop.getByRole('link', { name: 'Morph', exact: true })).toHaveAttribute('aria-current', 'location')
  await desktop.getByRole('link', { name: 'Sticky', exact: true }).click()
  await expect(page).toHaveTitle('Sticky · NEUI')
  await expect(desktop.getByRole('link', { name: 'Landscape', exact: true })).toHaveAttribute('aria-current', 'location')
  await expect(page.getByRole('link', { name: 'Open Sticky geometry and reference frames' })).toBeVisible()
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
