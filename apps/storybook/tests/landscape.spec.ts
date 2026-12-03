import { test, expect } from '@playwright/test'

test('the Landscape guide links all individual examples, including the combined playground', async ({ page }) => {
  await page.goto('./?path=/docs/utilities-landscape--docs')
  await expect(page.getByRole('heading', { name: 'Landscape', exact: true })).toBeVisible()
  await expect(page).toHaveTitle('Landscape · NEUI')
  await expect(page.getByRole('link', { name: 'NEUI on GitHub' })).toBeVisible()
  const menu = page.getByRole('combobox', { name: 'Example', exact: true })
  await expect(menu.locator('option')).toHaveCount(16)
  const keys = await menu.locator('option').evaluateAll((options) => options.map((o) => (o as HTMLOptionElement).value))
  const index = await (await page.request.get('./index.json')).json()
  expect(keys).toHaveLength(16)
  for (const key of keys) {
    const slug = key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
    expect(index.entries['utilities-landscape--' + slug]?.type).toBe('story')
  }
  await menu.selectOption('twoArcs')
  const sources = page.getByRole('group', { name: /^Source / })
  await sources.nth(1).getByRole('slider', { name: /Start/ }).press('ArrowRight')
  const actor = page.locator('[data-neui-landscape]')
  await expect(actor).toHaveCSS('--neui-light-at-2', '59%')
  await expect(actor).toHaveCSS('--neui-light-at', '9%')
  await menu.selectOption('playground')
  await page.getByRole('combobox', { name: 'Edit figure' }).selectOption('1')
  await page.getByLabel('Enabled', { exact: true }).uncheck()
  await expect(actor).toHaveCount(1)
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(actor).toHaveCount(2)
  await expect(page.getByRole('link', { name: 'Open this example' })).toHaveAttribute(
    'href',
    /utilities-landscape--playground$/,
  )
})

test('focus moves both sources under authored grain and keeps both inputs interactive', async ({ page }) => {
  await page.goto('./iframe.html?viewMode=story&id=utilities-landscape--focus')
  const first = page.getByRole('textbox', { name: 'First field' }),
    second = page.getByRole('textbox', { name: 'Second field' })
  await first.click()
  await expect(first).toBeFocused()
  await first.press('Tab')
  await expect(second).toBeFocused()
  await expect(page.locator('[data-neui-landscape]')).toHaveCSS('--neui-light-at', '25%')
  await expect(page.locator('[data-neui-landscape]')).toHaveCSS('--neui-light-at-2', '69%')
  await expect(page.locator('[data-neui-landscape-layer]')).toHaveCount(0)
  await expect(page.locator('#landscape-demo-canvas')).toHaveCSS('z-index', '1')
  await expect(page.locator('.ls-grain')).toHaveCSS('z-index', '2')
})

test('the Vite client follows canvas replacement and paints relief into the selected bitmap', async ({ page }) => {
  // Exercise the packed worker fallback deterministically, including the crop of an extended scene.
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type: string, ...args: unknown[]) {
      return type === 'webgl2' ? null : Reflect.apply(getContext, this, [type, ...args])
    } as typeof getContext
  })
  await page.goto('./iframe.html?id=utilities-landscape--circle&viewMode=story')
  const canvas = page.locator('#landscape-demo-canvas')
  const painted = () =>
    canvas.evaluate((el: HTMLCanvasElement) => {
      const { data } = el.getContext('2d')!.getImageData(0, 0, el.width, el.height)
      let low = 255,
        high = 0
      for (let i = 0; i < data.length; i += 16) {
        low = Math.min(low, data[i])
        high = Math.max(high, data[i])
      }
      return high - low
    })
  await expect.poll(painted).toBeGreaterThan(10)
  await canvas.evaluate((el) => {
    el.before(document.createElement('i'))
    el.remove()
  })
  await expect(page.locator('canvas')).toHaveCount(0)
  await page.locator('.ls-stage i').evaluate((marker) => {
    const late = document.createElement('canvas')
    late.id = 'landscape-demo-canvas'
    late.width = 321
    late.height = 131
    late.style.cssText = 'left:12px;top:8px;width:255px;height:120px;z-index:4'
    marker.after(late)
  })
  await expect.poll(painted).toBeGreaterThan(10)
  await expect(canvas).toHaveAttribute('width', '321')
  await expect(canvas).toHaveAttribute('height', '131')
  await expect(canvas).toHaveCSS('z-index', '4')
  await expect(page.locator('canvas')).toHaveCount(1)
})
