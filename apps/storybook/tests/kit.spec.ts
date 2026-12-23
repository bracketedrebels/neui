import { expect, test } from '@playwright/test'

const url = './iframe.html?id=utilities-kit--form&viewMode=story'
test.use({ viewport: { width: 390, height: 844 } })

test('pinned ends bound a virtual form list and keyboard selection survives filtering', async ({ page }) => {
  await page.goto(url)
  const field = page.locator('#projects')
  const trigger = field.locator('footer button')
  const search = field.getByRole('searchbox')
  await expect(field).toHaveClass(/ls-gap/)
  await expect.poll(() => field.evaluate(el => parseFloat(getComputedStyle(el).getPropertyValue('--ls-gap-len')))).toBeGreaterThan(0)
  await trigger.press('Enter')
  await expect(search).toBeFocused()
  await expect(field.locator('.neui-catalog')).toHaveCSS('height', '9216px')
  expect(await field.getByRole('checkbox').count()).toBeLessThan(40)
  await expect(field.locator('.neui-choice-chevron')).toHaveCSS('--icon-progress', '1')
  await expect(field).toHaveCSS('--neui-focus-active', '1')
  await page.evaluate(() => window.scrollTo(0, 3600))
  await expect.poll(() => field.evaluate(node => {
    const section = node.getBoundingClientRect()
    const head = node.querySelector('header')!.getBoundingClientRect()
    const foot = node.querySelector('footer')!.getBoundingClientRect()
    const label = node.querySelector('.neui-caption')!.getBoundingClientRect()
    const style = getComputedStyle(node)
    return Math.max(Math.abs(head.top - 14), Math.abs(foot.bottom - innerHeight + 14),
      Math.abs(section.top + parseFloat(style.getPropertyValue('--ls-inset-top')) - (label.top + label.height / 2)),
      Math.abs(section.bottom - parseFloat(style.getPropertyValue('--ls-inset-bottom')) - foot.bottom))
  })).toBeLessThan(1)
  await search.press('ArrowDown')
  await page.keyboard.press('End')
  const last = field.locator('[data-choice-index="143"] input')
  await expect(last).toBeFocused()
  await last.press('Space')
  await expect(last).toBeChecked()
  await search.fill('Атлас')
  await expect(field.getByRole('status')).toContainText('12')
  await search.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(field.locator('.neui-choice-chevron')).toHaveCSS('--icon-progress', '0')
  await trigger.press('Enter')
  await expect(field.locator('[data-choice-index="2"]')).toContainText('Меридиан')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})

test('partial drags cancel, full swipes remove once, undo and keyboard paths use the same order', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(url)
  const row = page.getByRole('button', { name: 'релиз', exact: true })
  await expect(row).toBeVisible()
  const box = (await row.boundingBox())!
  const drag = async (delta: number) => {
    const x = box.x + 45, y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + delta, y, { steps: 4 })
    await page.mouse.up()
  }
  await drag(28)
  await expect(row).toBeVisible()
  await drag(185)
  await expect(row).toHaveCount(0)
  await page.getByRole('button', { name: 'Вернуть удалённый тег' }).click()
  await expect(page.locator('#tags .neui-tag-name')).toHaveText(['релиз', 'дизайн'])
  await row.press('Delete')
  await expect(page.locator('#tags .neui-tag-name')).toHaveText(['дизайн'])
})

test('new native sections support direct rows, autofocus, varying labels and an opt-out', async ({ page }) => {
  await page.goto(url)
  await expect(page.locator('#projects')).toHaveClass(/ls-gap/)
  await page.evaluate(() => {
    const section = document.createElement('section')
    section.className = 'neui-ridge'
    section.id = 'ports'
    section.style.setProperty('--ls-enabled', 'off')
    section.innerHTML = '<header><span class="neui-caption">Port</span></header>' +
      '<button class="neui-row neui-focus-trackable">A</button>'.repeat(3) + '<footer></footer>'
    document.querySelector('form')!.prepend(section)
    section.querySelector('button')!.focus()
  })
  const field = page.locator('#ports')
  await expect(field).toHaveCSS('--neui-focus-active', '1')
  await expect(field).toHaveCSS('--ls-enabled', 'off')
  const rows = field.locator('button')
  await expect.poll(() => rows.evaluateAll(items => items[2].getBoundingClientRect().top - items[0].getBoundingClientRect().top)).toBe(96)
  const gap = () => field.evaluate(el => parseFloat(getComputedStyle(el).getPropertyValue('--ls-gap-len')))
  const before = await gap()
  await field.locator('.neui-caption').evaluate(label => { label.textContent = 'Available ports' })
  await expect.poll(gap).toBeGreaterThan(before)
  await field.evaluate(node => node.classList.remove('neui-ridge'))
  await expect(field).not.toHaveClass(/ls-gap/)
  await expect(field).toHaveCSS('--ls-enabled', 'off')
})

test('calendar, theme and the conditional address keep controlled drafts across disclosure', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(url)
  await page.getByRole('button', { name: 'Светлая тема' }).click()
  await expect(page.locator('.digest')).toHaveAttribute('data-theme', 'light')
  const day = page.locator('#date [data-segment=day]')
  await day.click()
  await expect(day).toHaveAttribute('aria-expanded', 'true')
  await day.press('Escape')
  await expect(day).toBeFocused()
  const address = page.getByRole('textbox', { name: 'Адрес для сводки' })
  await address.fill('hello@example.org')
  const delivery = page.locator('#channels')
  await delivery.locator('footer button').click()
  const email = delivery.getByRole('checkbox', { name: /Электронная почта/ })
  await email.uncheck({ force: true })
  await expect(address).toHaveCount(0)
  await email.check({ force: true })
  await expect(address).toHaveValue('hello@example.org')
})
