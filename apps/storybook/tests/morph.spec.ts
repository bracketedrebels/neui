import { expect, test } from '@playwright/test'

test('the ticket picker keeps the last valid value', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-morph--tickets&viewMode=story')
  const remove = page.getByRole('button', { name: 'Remove ticket' })
  await remove.click()
  await remove.click()
  await expect(page.getByRole('alert')).toContainText('between 1 and 6')
  await expect(page.getByLabel('Tickets', { exact: true })).toHaveText('1')
  await expect(page.getByText('$18', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Add ticket' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByText('$36', { exact: true })).toBeVisible()
})
