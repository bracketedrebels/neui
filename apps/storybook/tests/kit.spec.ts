import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

const url = './iframe.html?id=utilities-kit--form&viewMode=story'
test.use({ viewport: { width: 390, height: 844 } })

test('sticky ends bound a virtual form list and keyboard selection survives filtering', async ({ page }) => {
  await page.goto(url)
  const field = page.locator('#projects')
  const trigger = field.locator('footer button')
  const search = field.getByRole('searchbox')
  await expect(field).toHaveClass(/ls-gap/)
  await expect.poll(() => field.evaluate(el => parseFloat(getComputedStyle(el).getPropertyValue('--ls-gap-len')))).toBeGreaterThan(0)
  await trigger.press('Enter')
  await expect(search).toBeFocused()
  await expect(field.locator('.neui-catalog')).toHaveCSS('height', '8064px')
  expect(await field.getByRole('checkbox').count()).toBeLessThan(40)
  await expect(field.locator('.neui-choice-chevron')).toHaveCSS('--icon-progress', '1')
  await expect(field).toHaveCSS('--neui-focus-active', '1')
  await page.evaluate(() => window.scrollTo(0, 3600))
  await expect.poll(() => field.evaluate(node => {
    const head = node.querySelector('header')!.getBoundingClientRect()
    const foot = node.querySelector('footer')!.getBoundingClientRect()
    const label = node.querySelector('.neui-caption')!.getBoundingClientRect()
    return Math.max(Math.abs(head.top - 40), Math.abs(foot.bottom - innerHeight + 12),
      Math.abs(head.top - label.bottom))
  })).toBeLessThan(1)
  await search.press('ArrowDown')
  await page.keyboard.press('End')
  const last = field.locator('[data-choice-index="143"] input')
  await expect(last).toBeFocused()
  await expect.poll(() => last.evaluate(node => {
    const field = node.closest('section')!
    const row = node.closest('label')!.getBoundingClientRect()
    return row.bottom <= field.querySelector('footer')!.getBoundingClientRect().top + 1
  })).toBe(true)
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

test('a notched caption ends on the baseline and its three rounded corners follow the controls', async ({ page }) => {
  await page.goto(url)
  await page.evaluate(() => document.fonts.ready)
  const field = page.locator('#projects')
  await expectNativeFrame(field)
  const shape = () => field.evaluate(node => {
    const label = node.querySelector('.neui-caption')!
    const probe = document.createElement('span')
    probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'
    label.append(probe)
    const baseline = probe.getBoundingClientRect().top
    probe.remove()
    const style = getComputedStyle(node)
    const rect = node.getBoundingClientRect()
    const pill = node.querySelector('footer button')!
    const row = node.querySelector('.neui-choice')!
    const face = getComputedStyle(pill, '::before')
    const left = label.getBoundingClientRect().left
    const radius = parseFloat(style.borderTopRightRadius)
    const action = parseFloat(style.borderBottomRightRadius)
    return {
      left: left - rect.left,
      top: Math.round(node.getBoundingClientRect().top - baseline),
      square: parseFloat(style.borderTopLeftRadius),
      notch: parseFloat(style.getPropertyValue('--ls-gap-at')) + parseFloat(style.getPropertyValue('--ls-gap-len')) > 100,
      row: radius - parseFloat(getComputedStyle(row).borderTopRightRadius),
      bottom: parseFloat(style.borderBottomLeftRadius) - radius,
      action: action - parseFloat(face.borderBottomRightRadius),
      actionInset: rect.bottom - pill.getBoundingClientRect().bottom + parseFloat(face.bottom),
    }
  })
  const expected = { left: 0, top: 0, square: 0, notch: true, row: 11, bottom: 0, action: 11, actionInset: 11 }
  await expect.poll(shape).toEqual(expected)
  await field.locator('.neui-caption').evaluate(label => { label.textContent += ' '.repeat(2) + 'доступные для команды' })
  await expect.poll(shape).toEqual(expected)
})

test('expanding a warm catalogue avoids serializing canvas images throughout both transitions', async ({ page }) => {
  await page.goto(url)
  const field = page.locator('#projects')
  await page.evaluate(() => document.fonts.ready)
  await expectNativeFrame(field)
  const result = await field.evaluate(async node => {
    const trigger = node.querySelector('footer button') as HTMLButtonElement
    const list = node.querySelector('.neui-catalog-window')!
    const frame = () => new Promise(requestAnimationFrame)
    const toggle = async () => {
      trigger.click()
      await frame()
      await Promise.allSettled(list.getAnimations().map(motion => motion.finished))
      await frame()
      await frame()
    }
    await toggle()
    await toggle()
    const encode = HTMLCanvasElement.prototype.toDataURL
    let encodes = 0
    HTMLCanvasElement.prototype.toDataURL = function (...args) {
      if (this.width > 300) encodes++
      return encode.apply(this, args)
    }
    try {
      await toggle()
      const rows = node.querySelectorAll('[data-choice-index]').length
      const expanded = trigger.getAttribute('aria-expanded')
      await toggle()
      return { rows, expanded, collapsed: trigger.getAttribute('aria-expanded'), encodes }
    } finally {
      HTMLCanvasElement.prototype.toDataURL = encode
    }
  })
  expect(result).toMatchObject({ expanded: 'true', collapsed: 'false', encodes: 0 })
  expect(result.rows).toBeGreaterThan(10)
  expect(result.rows).toBeLessThan(30)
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
  await expect(field.locator('footer:empty:last-child')).toHaveCount(1)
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

for (const backend of ['WebGL 2', 'CPU']) {
  test(`scroll keeps the gap and both ends aligned after layout on ${backend}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    if (backend === 'CPU') await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
        return args[0] === 'webgl2' ? null : Reflect.apply(get, this, args)
      } as typeof get
    })
    await page.goto(url)
    await page.locator('#projects.ls-gap').waitFor()
    await page.evaluate(() => document.fonts.ready)
    const overlay = page.locator('canvas.digest-material')
    await expect.poll(() => overlay.evaluate(node => (node as HTMLCanvasElement).width)).toBe(390)


    const { field } = await focusProject(page, false)
    for (const y of [2340, 2270, 2300]) {
      await page.evaluate(y => window.scrollTo(0, y), y)
      await expect.poll(() => field.evaluate(node => {
        const rect = node.getBoundingClientRect()
        const caption = node.querySelector('.neui-caption')!.getBoundingClientRect()
        const footer = node.querySelector('footer')!.getBoundingClientRect()
        return Math.max(Math.abs(Math.max(rect.top, 40) - caption.bottom), Math.abs(Math.min(rect.bottom, innerHeight - 12) - footer.bottom))
      })).toBeLessThan(1)
      await expect.poll(() => field.evaluate(node => {
        const rect = node.getBoundingClientRect()
        const row = node.querySelector('[data-choice-index="44"]')!.getBoundingClientRect()
        const copy = document.createElement('canvas')
        copy.width = innerWidth
        copy.height = innerHeight
        const ctx = copy.getContext('2d')!
        const layer = document.querySelector<HTMLCanvasElement>('.digest-material')!
        const bounds = layer.getBoundingClientRect()
        ctx.drawImage(layer, bounds.left, bounds.top, bounds.width, bounds.height)
        return [rect.left, rect.right].every(x => {
          const pixels = ctx.getImageData(x - 4, row.top + row.height / 2, 8, 1).data
          return pixels.some((channel, i) => i % 4 === 0 && channel > 160 && pixels[i + 3] > 64)
        })
      })).toBe(true)
    }
  })
}

test('one native section contains 144 direct rows at fractional DPR', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.25 })
  try {
    await page.goto('./iframe.html?id=utilities-kit--frame&viewMode=story')
    const field = page.locator('.neui-ridge')
    await expectNativeFrame(field)
    await expect(field.locator(':scope > label')).toHaveCount(144)
    await expect(field.locator(':scope > :not(label)')).toHaveCount(0)
    await page.evaluate(() => window.scrollTo(0, 3200))
    for (const height of [844, 706, 790]) {
      await page.setViewportSize({ width: 390, height })
      await expect.poll(() => field.evaluate(node => {
        const rect = node.getBoundingClientRect()
        return Math.max(rect.top, innerHeight - rect.bottom)
      })).toBeLessThan(1)
    }
  } finally {
    await page.close()
  }
})

async function expectNativeFrame(field: Locator) {
  await expect(field).toHaveClass(/ls-gap/)
  await expect(field.locator(':scope > .neui-contour')).toHaveCount(0)
  for (const pseudo of ['::before', '::after']) {
    expect(await field.evaluate((node, part) => getComputedStyle(node, part).content, pseudo)).toBe('none')
  }
  await expect(field.page().locator('canvas.digest-material')).toHaveCount(1)
}

test('both lamps fit the actual trackable in either theme and allow a fixed length', async ({ page }) => {
  const { field, row } = await focusProject(page)
  const lengths = () => field.evaluate(node => {
    const style = getComputedStyle(node)
    const value = (name: string) => parseFloat(style.getPropertyValue(name))
    const top = node.querySelector('.neui-caption')!.getBoundingClientRect().bottom
    const bottom = node.querySelector('footer')!.getBoundingClientRect().bottom
    const radii = 2 * parseFloat(style.borderTopRightRadius) + parseFloat(style.borderBottomRightRadius)
    const length = 2 * (node.getBoundingClientRect().width + bottom - top) - (2 - Math.PI / 2) * radii
    const target = document.activeElement!.closest('.neui-focus-trackable')!
    return [target.getBoundingClientRect().height, value('--neui-focus-height'),
      ...[1, 2].map(n => Math.round(length * value('--ls-lamp-' + n + '-len') / 100))]
  })
  await expect.poll(lengths).toEqual([56, 56, 56, 56])
  const transitions = await field.evaluateHandle(node => {
    const properties: string[] = []
    node.addEventListener('transitionrun', event => {
      if (event.target === node && event instanceof TransitionEvent && event.propertyName.endsWith('-len')) {
        properties.push(event.propertyName)
      }
    })
    return properties
  })
  const start = await page.evaluate(() => scrollY)
  await field.locator('footer button').evaluate((node: HTMLElement) => node.focus({ preventScroll: true }))
  await expect.poll(lengths).toEqual([44, 44, 44, 44])
  expect(await page.evaluate(() => scrollY)).toBe(start)
  expect((await transitions.jsonValue()).sort()).toEqual(['--ls-lamp-1-len', '--ls-lamp-2-len'])
  await page.locator('.digest').evaluate(el => el.setAttribute('data-theme', 'light'))
  await field.getByRole('searchbox').evaluate((node: HTMLElement) => node.focus({ preventScroll: true }))
  await expect.poll(lengths).toEqual([48, 48, 48, 48])
  await row.focus()
  await expect.poll(lengths).toEqual([56, 56, 56, 56])
  await field.evaluate(node => node.style.setProperty('--neui-band', '22px'))
  await expect.poll(lengths).toEqual([56, 56, 22, 22])
})

async function focusProject(page: Page, navigate = true) {
  if (navigate) await page.goto(url)
  const field = page.locator('#projects')
  await field.locator('footer button').press('Enter')
  await expect(field.getByRole('searchbox')).toBeFocused()
  await expect(field.locator('.neui-catalog')).toHaveCSS('height', '8064px')
  await page.evaluate(() => window.scrollTo(0, 2300))
  const row = field.locator('[data-choice-index="44"] input')
  await row.evaluate((node: HTMLInputElement) => node.focus({ preventScroll: true }))
  await expect(row).toBeFocused()
  return { field, row }
}
