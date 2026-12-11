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
