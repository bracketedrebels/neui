import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('iframe.html?id=utilities-focus-tracker--nested&viewMode=story')
  await page.getByRole('textbox').first().waitFor()
})

test('publishes the eight border-box values on each ancestor, switches branches and preserves the last rect', async ({ page }) => {
  const form = page.locator('.focus-demo form')
  const sections = form.locator('section')
  const sender = page.getByRole('textbox', { name: 'Sender Name' })
  await sender.focus()
  await expect(sections.first()).toHaveCSS('--neui-focus-active', '1')
  await expect(sections.last()).toHaveCSS('--neui-focus-active', '0')
  await expect(sender).toHaveCSS('--neui-focus-width', '0px')
  const matches = () => form.evaluate(node => {
    const target = document.activeElement!.closest('label')!.getBoundingClientRect()
    return [node, document.activeElement!.closest('section')!].every(receiver => {
      const box = receiver.getBoundingClientRect()
      const fields = ['x', 'y', 'width', 'height', 'tracker-x', 'tracker-y', 'tracker-width', 'tracker-height']
      const values = [target.x - box.x, target.y - box.y, target.width, target.height, box.x, box.y, box.width, box.height]
      return fields.every((field, i) => Math.abs(parseFloat(getComputedStyle(receiver).getPropertyValue('--neui-focus-' + field)) - values[i]) < 0.01)
    })
  })
  await expect.poll(matches).toBe(true)
  await sender.evaluate(node => node.closest('label')!.style.transform = 'translate(12.5px, -7px)')
  await expect.poll(matches).toBe(true)
  const previous = await sections.first().evaluate(node => node.style.cssText)
  await page.getByRole('textbox', { name: 'Recipient Email' }).focus()
  await expect.poll(matches).toBe(true)
  await expect(sections.first()).toHaveCSS('--neui-focus-active', '0')
  expect(await sections.first().evaluate(node => node.style.cssText)).toBe(previous.replace('--neui-focus-active: 1;', '--neui-focus-active: 0;'))
  await page.getByRole('button', { name: 'Outside the form' }).focus()
  await expect(form).toHaveCSS('--neui-focus-active', '0')
})

test('tracks a nested scrolling viewport, layout shifts, resize and removal', async ({ page }) => {
  const section = page.locator('.focus-demo section').first()
  await section.evaluate(node => { node.style.height = '90px'; node.style.overflow = 'auto' })
  const input = page.getByRole('textbox', { name: 'Sender Name' })
  await input.focus()
  await expect(section).toHaveCSS('--neui-focus-active', '1')
  const matches = () => section.evaluate(node => {
    const box = node.getBoundingClientRect()
    const field = node.querySelector('label')!.getBoundingClientRect()
    return Math.abs(parseFloat(node.style.getPropertyValue('--neui-focus-y')) - (field.y - box.y)) < .01 &&
      Math.abs(parseFloat(node.style.getPropertyValue('--neui-focus-width')) - field.width) < .01
  })
  await section.evaluate(node => { node.scrollTop = 24 })
  await expect.poll(matches).toBe(true)
  await section.evaluate(node => { node.querySelector('h3')!.style.marginBottom = '36px' })
  await section.evaluate(node => { node.querySelector('label')!.style.width = '124px' })
  await expect.poll(matches).toBe(true)
  await input.evaluate(node => node.remove())
  await expect(section).toHaveCSS('--neui-focus-active', '0')
})

test('nearest marked wrapper owns the target and trackers below it stay inactive', async ({ page }) => {
  const section = page.locator('.focus-demo section').first()
  await section.evaluate(node => {
    node.classList.add('neui-focus-trackable')
    const label = node.querySelector('label')!
    label.className = 'neui-focus-tracker'
  })
  await section.locator('input').first().focus()
  await expect(page.locator('.focus-demo form')).toHaveCSS('--neui-focus-active', '1')
  await expect(section).toHaveCSS('--neui-focus-active', '0')
  await expect(section.locator('label').first()).toHaveCSS('--neui-focus-active', '0')
})

test('tracks focus switches inside open shadow roots', async ({ page }) => {
  const section = page.locator('.focus-demo section').first()
  await section.evaluate(node => {
    const host = document.createElement('div')
    node.append(host)
    host.attachShadow({ mode: 'open' }).innerHTML = '<div class="neui-focus-tracker"><button class="neui-focus-trackable">First</button><button>Second</button></div>'
  })
  const inner = section.locator('div.neui-focus-tracker')
  await inner.getByText('First').focus()
  await expect(inner).toHaveCSS('--neui-focus-active', '1')
  await expect(section).toHaveCSS('--neui-focus-active', '1')
  await inner.getByText('Second').focus()
  await expect(inner).toHaveCSS('--neui-focus-active', '0')
  await inner.getByText('First').focus()
  await expect(inner).toHaveCSS('--neui-focus-active', '1')
})

test('detects a layout shift from a sibling outside the active path without a resize or scroll', async ({ page }) => {
  const input = page.getByRole('textbox', { name: 'Sender Name' })
  const form = page.locator('.focus-demo form')
  await input.focus()
  await expect(form).toHaveCSS('--neui-focus-active', '1')
  const before = await form.evaluate(el => parseFloat(el.style.getPropertyValue('--neui-focus-tracker-y')))
  await page.locator('.focus-demo > p').evaluate(el => { el.style.marginBottom = '86px' })
  await expect.poll(() => form.evaluate(el => parseFloat(el.style.getPropertyValue('--neui-focus-tracker-y')))).toBeGreaterThan(before + 40)
})

test('follows a moving ancestor through a CSS transform transition', async ({ page }) => {
  const section = page.locator('.focus-demo section').first()
  await section.locator('input').first().focus()
  await expect(section).toHaveCSS('--neui-focus-active', '1')
  const positions = await section.evaluate(async node => {
    const read = () => parseFloat(node.style.getPropertyValue('--neui-focus-tracker-x'))
    const start = read()
    node.style.transition = 'transform 400ms linear'
    node.style.transform = 'translateX(80px)'
    const samples = []
    const deadline = performance.now() + 550
    while (performance.now() < deadline) {
      await new Promise(resolve => requestAnimationFrame(resolve))
      samples.push(read() - start)
    }
    return samples
  })
  expect(positions.some(x => x > 1 && x < 79)).toBe(true)
  expect(positions.at(-1)).toBeCloseTo(80, 1)
})

test('the inspector shows computed receiver and target values and follows geometry while typing', async ({ page }) => {
  const table = page.getByRole('table', { name: 'Computed CSS properties on each element' })
  const value = (name: string) => table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: '--neui-focus-' + name, exact: true }) }).getByRole('cell')
  await page.getByRole('textbox', { name: 'Sender Name' }).focus()
  await expect(value('active')).toHaveText(['1', '1', '0', '0'])
  const label = page.locator('label[data-name="Sender Name"]')
  await label.evaluate(node => { node.style.width = '125px' })
  await expect(value('width').first()).toHaveText('125px')
  await expect(value('width').last()).toHaveText('0px')
  await page.getByRole('textbox', { name: 'Recipient Email' }).focus()
  await expect(value('active')).toHaveText(['1', '0', '1', '0'])
  await page.getByRole('button', { name: 'Outside the form' }).focus()
  await expect(value('active')).toHaveText(['0', '0', '0', '—'])
})
