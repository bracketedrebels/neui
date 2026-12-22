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

test('invoice recipients keep independent names across branch switches', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-morph--branches&viewMode=story')
  const recipient = page.getByRole('combobox', { name: 'Bill to' })
  const person = page.getByLabel('Full name')
  const company = page.getByLabel('Company name')
  await person.fill('Grace Hopper')
  await recipient.selectOption('company')
  await expect(company).toHaveValue('')
  await company.fill('Acme')
  await recipient.selectOption('person')
  await expect(person).toHaveValue('Grace Hopper')
  await recipient.selectOption('company')
  await expect(company).toHaveValue('Acme')
})
