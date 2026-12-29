import { expect, test } from '@playwright/test'

for (const [label, url] of [
  ['project homepage', './'],
  ['published npm link', './?path=/docs/utilities-leaving--docs'],
]) {
  test(`the ${label} opens the standalone guide`, async ({ page }) => {
    await page.goto(url)
    await expect(page.getByRole('heading', { level: 1, name: 'Leaving' })).toBeVisible()
    await expect(page).toHaveTitle('Leaving · React unmount animations with CSS · NEUI')
    const github = page.getByRole('link', { name: 'NEUI on GitHub' })
    await expect(github).toBeInViewport()
    await expect(github).toHaveAttribute('href', 'https://github.com/bracketedrebels/neui')
    await expect(page.locator('#storybook-preview-iframe')).toHaveCount(0)
    await page.getByRole('button', { name: 'Hide', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Show', exact: true })).toBeVisible()
    const source = page.getByRole('heading', { name: /Example source/ })
    await source.scrollIntoViewIfNeeded()
    await expect(source).toBeInViewport()
  })
}

test('the same node survives a reversed exit and unmounts after a completed transition', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-leaving--fade&viewMode=story')
  const notice = page.getByText('Changes saved')
  await expect(notice).toBeVisible()
  await notice.evaluate(async node => {
    await Promise.allSettled(node.getAnimations().map(animation => animation.finished))
    node.setAttribute('data-identity', 'original')
  })
  const hide = page.getByRole('button', { name: 'Hide' })
  await hide.click()
  await expect(notice).toHaveAttribute('inert', '')
  await expect(notice).toHaveAttribute('aria-hidden', 'true')
  await page.getByRole('button', { name: 'Show' }).click()
  await expect(notice).toHaveAttribute('data-identity', 'original')
  await expect(notice).not.toHaveAttribute('data-leaving')
  await hide.click()
  await expect(notice).toHaveCount(0)
})

test('stable keys restore the same row during exit', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-leaving--keyed-list&viewMode=story')
  const row = page.locator('li').filter({ hasText: 'runtime.js' })
  await row.evaluate(node => node.setAttribute('data-identity', 'runtime'))
  await page.getByRole('button', { name: 'Remove runtime.js' }).click()
  await expect(row).toHaveAttribute('data-leaving', 'true')
  await page.getByRole('button', { name: 'Restore list' }).click()
  await expect(row).toHaveAttribute('data-identity', 'runtime')
  await expect(row).not.toHaveAttribute('inert')
})

test('the disclosure preset respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./iframe.html?id=utilities-leaving--disclosure&viewMode=story')
  const text = page.getByText('Build complete. All checks passed.')
  await expect(text).toBeVisible()
  await expect(page.locator('.neui-collapse-block')).toHaveCSS('transition-property', 'none')
  await page.getByRole('button', { name: 'Collapse' }).click()
  await expect(text).toHaveCount(0)
})
