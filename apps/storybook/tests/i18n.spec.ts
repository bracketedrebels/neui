import { expect, test } from '@playwright/test'

test('navigates to I18N and formats the same message in both languages', async ({ page }) => {
  await page.goto('./?path=/docs/utilities-leaving--docs')
  await page.getByRole('link', { name: 'I18N', exact: true }).click()
  await expect(page).toHaveTitle('I18N · Typed translation tags for TypeScript · NEUI')
  await expect(page.getByRole('link', { name: 'I18N', exact: true })).toHaveAttribute('aria-current', 'page')
  const example = page.getByRole('region', { name: 'ICU translation example' })
  await expect(example).toContainText('Selection · 2 files')
  await example.getByLabel('Language').selectOption('ru')
  await expect(example).toContainText('Выбрано · 2 файла')
  for (const [count, text] of [['1', '1 файл'], ['5', '5 файлов'], ['21', '21 файл']]) {
    await example.getByLabel('File count').selectOption(count)
    await expect(example.locator('[aria-live]')).toHaveText('Выбрано · ' + text)
  }
  await example.getByLabel('Language').selectOption('en')
  await expect(example).toContainText('Selection · 21 files')
  await page.getByRole('link', { name: 'Landscape', exact: true }).click()
  await expect(page).toHaveTitle('Landscape · CSS surface relief and dynamic lighting · NEUI')
})
