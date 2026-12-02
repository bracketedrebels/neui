import { expect, test } from '@playwright/test'

test('the published guide renders and embeds an interactive example', async ({ page }) => {
  await page.goto('./?path=/docs/utilities-leaving--docs')
  const docs = page.frameLocator('#storybook-preview-iframe')
  await expect(docs.getByRole('heading', { level: 1, name: /Leaving$/ })).toBeVisible()
  await expect(docs.getByRole('heading', { name: 'Раскрытие по высоте' })).toBeVisible()
  await docs.getByRole('button', { name: 'Скрыть', exact: true }).click()
  await expect(docs.getByRole('button', { name: 'Показать', exact: true })).toBeVisible()
})

test('the same node survives a reversed exit and unmounts after a completed transition', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-leaving--fade&viewMode=story')
  const notice = page.getByText('Изменения сохранены')
  await expect(notice).toBeVisible()
  await notice.evaluate(async node => {
    await Promise.allSettled(node.getAnimations().map(animation => animation.finished))
    node.setAttribute('data-identity', 'original')
  })
  const hide = page.getByRole('button', { name: 'Скрыть' })
  await hide.click()
  await expect(notice).toHaveAttribute('inert', '')
  await expect(notice).toHaveAttribute('aria-hidden', 'true')
  await page.getByRole('button', { name: 'Показать' }).click()
  await expect(notice).toHaveAttribute('data-identity', 'original')
  await expect(notice).not.toHaveAttribute('data-leaving')
  await hide.click()
  await expect(notice).toHaveCount(0)
})

test('stable keys restore the same row during exit', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-leaving--keyed-list&viewMode=story')
  const row = page.locator('li').filter({ hasText: 'runtime.js' })
  await row.evaluate(node => node.setAttribute('data-identity', 'runtime'))
  await page.getByRole('button', { name: 'Убрать runtime.js' }).click()
  await expect(row).toHaveAttribute('data-leaving', 'true')
  await page.getByRole('button', { name: 'Восстановить список' }).click()
  await expect(row).toHaveAttribute('data-identity', 'runtime')
  await expect(row).not.toHaveAttribute('inert')
})

test('the disclosure preset respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./iframe.html?id=utilities-leaving--disclosure&viewMode=story')
  const text = page.getByText('Сборка завершена. Все проверки прошли.')
  await expect(text).toBeVisible()
  await expect(page.locator('.neui-collapse-block')).toHaveCSS('transition-property', 'none')
  await page.getByRole('button', { name: 'Свернуть' }).click()
  await expect(text).toHaveCount(0)
})
