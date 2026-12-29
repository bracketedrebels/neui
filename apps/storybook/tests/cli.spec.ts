import { expect, test } from '@playwright/test'
import { discoverGuides } from '../.storybook/guide-graph.mjs'
import { guideMetadata, markdownPath, markdownUrl } from '../.storybook/guide-seo.mjs'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

test('opens the CLI guide and discloses the package installation strategy', async ({ page }) => {
  await page.goto('./?path=/docs/utilities-leaving--docs')
  await page.getByRole('link', { name: 'CLI', exact: true }).click()
  await expect(page).toHaveTitle('CLI · Install and configure Vite utilities · NEUI')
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
  const guides = discoverGuides(fileURLToPath(new URL('../', import.meta.url)))
  expect(entries.length).toBe(guides.length)
  const site = JSON.parse(readFileSync(new URL('../.storybook/site.json', import.meta.url), 'utf8'))
  const agentIndex = await page.request.get('./llms.txt')
  expect(agentIndex.ok()).toBe(true)
  const llms = await agentIndex.text()
  expect(llms).toContain('## Core libraries')
  expect(llms).toContain('## Extensions')
  expect(Array.from(llms.matchAll(/^\- \[.*?\]\((.*?)\):/gm), match => match[1]).sort())
    .toEqual(guides.map(markdownUrl(site)).sort())
  const sitemap = await page.request.get('./sitemap.xml')
  expect(sitemap.ok()).toBe(true)
  const urls = Array.from((await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g), match => match[1])
  expect(urls).toEqual(guides.map(guide => guideMetadata(site)(guide).canonical))
  const verification = await page.request.get('./google87656667406e7858.html')
  expect(verification.ok()).toBe(true)
  expect((await verification.text()).trim()).toBe('google-site-verification: google87656667406e7858.html')
  for (const entry of entries) {
    await page.goto('./?path=/docs/' + entry.id)
    const nav = page.getByRole('navigation', { name: 'Package guides' })
    await expect(nav.locator('a[aria-current]')).toHaveCount(1)
    await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(/Installation/)
    await expect(page.getByRole('link', { name: 'NEUI on GitHub' })).toBeVisible()
    const guide = guides.find(guide => guide.id === entry.id)!
    const metadata = guideMetadata(site)(guide)
    const markdown = await page.request.get('./' + markdownPath(guide))
    expect(markdown.ok()).toBe(true)
    const body = await markdown.text()
    expect(body).toContain('## Installation')
    expect(body).toContain('Package: `' + guide.packageName + '`')
    expect(body).toContain(metadata.canonical)
    if (guide.folder === 'cli') expect(body).toContain('"export": "neuiLandscape"')
    if (guide.folder === 'i18n') expect(body).toContain('export const fileCount = tr')
    await expect(page).toHaveTitle(metadata.title)
    await expect(page.locator('head meta[name="description"]')).toHaveAttribute('content', metadata.description)
    await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute('href', metadata.canonical)
    await expect(page.locator('head link[rel="alternate"][type="text/markdown"]')).toHaveAttribute('href', markdownUrl(site)(guide))
    await expect(page.locator('head link[rel="describedby"]')).toHaveAttribute('href', './llms.txt')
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
  await expect(page).toHaveTitle('Shift · Sliding icon transitions · NEUI')
  await expect(root.getByRole('link', { name: 'Icons', exact: true })).toHaveAttribute('aria-current', 'location')
  await expect(details.getByRole('link', { name: 'Shift', exact: true })).toHaveAttribute('aria-current', 'page')
  await details.getByRole('link', { name: 'Try the transition' }).click()
  await expect(page).toHaveURL(/#try-the-transition$/)
  await page.getByRole('button', { name: 'Toggle icons' }).click()
  await expect(page.getByRole('button', { name: 'Toggle icons' })).toHaveAttribute('aria-pressed', 'true')
  await details.getByRole('link', { name: '← Icons' }).click()
  await expect(page).toHaveTitle('Icons · Tailwind CSS animated SVG icons · NEUI')
  await expect(page.getByText('Local shift', { exact: true })).toHaveCount(0)
  await page.setViewportSize({ width: 1280, height: 900 })
  const desktop = page.getByRole('navigation', { name: 'Package guides' })
  await desktop.getByRole('link', { name: 'Branching', exact: true }).click()
  await expect(page).toHaveTitle('Branching · Branching forms and draft restoration · NEUI')
  await expect(desktop.getByRole('link', { name: 'Branching', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(desktop.getByRole('link', { name: 'Morph', exact: true })).toHaveAttribute('aria-current', 'location')
  await desktop.getByRole('link', { name: 'Sticky', exact: true }).click()
  await expect(page).toHaveTitle('Sticky · Sticky relief geometry and reference frames · NEUI')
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

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
  test(`scrolling after an anchor jump stays in the new section at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto('./?path=/docs/utilities-icons--docs')
    const nav = page.getByRole('navigation', { name: 'On this page' })
    const geometry = nav.getByRole('link', { name: 'Geometry and state', exact: true })
    const policies = nav.getByRole('link', { name: 'Modular policies', exact: true })
    await geometry.click()
    await expect(page).toHaveURL(/#geometry-and-state$/)
    await expect(geometry).toHaveAttribute('aria-current', 'location')

    const scrollToSection = async (id: string) => {
      const target = await page.locator('#' + id).evaluate(heading => {
        const top = document.querySelector('.guide-bar')!.getBoundingClientRect().bottom
        return Math.round(window.scrollY + heading.getBoundingClientRect().top - top - 8)
      })
      await page.evaluate(y => window.scrollTo(0, y), target)
      return target
    }

    const target = await scrollToSection('modular-policies')
    await expect(policies).toHaveAttribute('aria-current', 'location')
    // Allow Storybook's deferred hash scroll (200ms plus smooth scrolling) to run
    // if the scrollspy has accidentally caused the document to re-render.
    await page.waitForTimeout(800)
    expect(Math.abs(await page.evaluate(() => window.scrollY) - target)).toBeLessThan(3)
    await expect(policies).toHaveAttribute('aria-current', 'location')
    await expect(page).toHaveURL(/#geometry-and-state$/)

    // Explicit navigation must still work, even after manual scrolling.
    const installation = nav.getByRole('link', { name: 'Installation', exact: true })
    await installation.click()
    await expect(page).toHaveURL(/#installation$/)
    await expect(installation).toHaveAttribute('aria-current', 'location')
  })
}
