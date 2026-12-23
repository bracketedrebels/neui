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

for (const backend of ['WebGL 2', 'CPU']) {
  test(`scroll keeps the gap and both sticky edges aligned in the current frame on ${backend}`, async ({ page }) => {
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
    const layer = page.locator('canvas[data-neui-landscape-auto]')
    await expect.poll(() => layer.evaluate(node => (node as HTMLCanvasElement).width)).toBe(390)
    const samples = await layer.evaluate(async (node) => {
      const canvas = node as HTMLCanvasElement
      const copy = document.createElement('canvas')
      copy.width = canvas.width
      copy.height = canvas.height
      const ctx = copy.getContext('2d')!
      ctx.globalCompositeOperation = 'copy'
      const ridge = document.getElementById('projects')!
      const results = []
      const step = (y: number) => new Promise<void>(resolve => {
        window.addEventListener('scroll', () => requestAnimationFrame(() => resolve()), { once: true })
        window.scrollTo(0, y)
      })
      // Cross the sticky threshold without waiting for the geometry to catch up.
      for (const y of [64, 170, 212, 242, 260, 145]) {
        await step(y)
        const label = ridge.querySelector('.neui-caption')!.getBoundingClientRect()
        const foot = ridge.querySelector('footer')!.getBoundingClientRect()
        ctx.drawImage(canvas, 0, 0)
        const alpha = (x: number, y: number) => {
          const strip = ctx.getImageData(Math.floor(x), Math.floor(y) - 1, 1, 3).data
          return Math.max(strip[3], strip[7], strip[11])
        }
        const top = label.top + label.height / 2
        results.push([alpha(label.left + label.width / 2, top), alpha(label.right + 18, top), alpha(195, foot.bottom)])
      }
      return results
    })
    for (const [gap, top, bottom] of samples) {
      expect(gap).toBe(0)
      expect(top).toBeGreaterThan(50)
      expect(bottom).toBeGreaterThan(50)
    }
  })
}

test('both focus lamps follow the field as its header sticks', async ({ page }) => {
  await page.goto(url)
  await page.locator('#tags input[type=text]').focus()
  await expect(page.locator('#tags')).toHaveCSS('--neui-focus-active', '1')
  await page.evaluate(() => document.fonts.ready)
  const field = page.locator('#tags .neui-entry')
  const offsets = (scroll: number) => field.evaluate(async (entry, y) => {
    if (scrollY !== y) {
      await new Promise<void>(resolve => {
        window.addEventListener('scroll', () => requestAnimationFrame(() => resolve()), { once: true })
        window.scrollTo(0, y)
      })
    }
    const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-neui-landscape-auto]')!
    const copy = document.createElement('canvas')
    copy.width = canvas.width
    copy.height = canvas.height
    const ctx = copy.getContext('2d')!
    ctx.drawImage(canvas, 0, 0)
    const rect = entry.getBoundingClientRect()
    const center = rect.top + rect.height / 2
    // Sample the emitted warm filaments independently on the two sides.
    const width = 32
    return [0, copy.width - width].map(x => {
      const pixels = ctx.getImageData(x, 0, width, copy.height).data
      let total = 0, count = 0
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] - pixels[i + 2] <= 29 || pixels[i + 3] <= 100) continue
        total += Math.floor(i / (width * 4)) + 0.5
        count++
      }
      return count ? total / count - center : copy.height
    })
  }, scroll)
  // The two wall normals give the glow an asymmetric fringe. Check each
  // side to two pixels and the centre of the pair to one pixel.
  await expect.poll(async () => Math.max(...(await offsets(0)).map(Math.abs))).toBeLessThan(2)
  for (const y of [326, 570, 326]) {
    const [left, right] = await offsets(y)
    expect(Math.max(Math.abs(left), Math.abs(right))).toBeLessThan(2)
    expect(Math.abs((left + right) / 2)).toBeLessThan(1)
  }
})

test('scrolling between two pinned edges retains the lit frame without sampling SVG or redrawing', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(url)
  const field = page.locator('#projects')
  await field.locator('footer button').press('Enter')
  await expect(field.getByRole('searchbox')).toBeFocused()
  await expect(field).toHaveCSS('--neui-focus-active', '1')
  await page.evaluate(() => document.fonts.ready)
  const stats = await field.evaluate(async node => {
    const frame = () => new Promise(requestAnimationFrame)
    window.scrollTo(0, 1100)
    for (let i = 0; i < 5; i++) await frame()
    const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-neui-landscape-auto]')!
    const gl = canvas.getContext('webgl2')!
    const draw = gl.drawArrays, instanced = gl.drawArraysInstanced
    const sample = SVGGeometryElement.prototype.getPointAtLength
    let points = 0, draws = 0
    gl.drawArrays = function (...args) { draws++; draw.apply(this, args) }
    gl.drawArraysInstanced = function (...args) { draws++; instanced.apply(this, args) }
    SVGGeometryElement.prototype.getPointAtLength = function (s) { points++; return sample.call(this, s) }
    try {
      const before = node.querySelector('[data-choice-index]')!.getAttribute('data-choice-index')
      for (const y of [1196, 1340, 2252, 4268, 4652]) {
        // A JS scroller can move the page in an earlier animation callback.
        // Queue a scene update for that same frame, before the next scroll event.
        const moved = new Promise<void>(resolve => requestAnimationFrame(() => {
          window.scrollTo(0, y)
          resolve()
        }))
        node.setAttribute('data-scroll-step', String(y))
        await moved
        await frame()
        await frame()
      }
      const after = node.querySelector('[data-choice-index]')!.getAttribute('data-choice-index')
      return { points, draws, changed: before !== after }
    } finally {
      gl.drawArrays = draw
      gl.drawArraysInstanced = instanced
      SVGGeometryElement.prototype.getPointAtLength = sample
      node.removeAttribute('data-scroll-step')
    }
  })
  expect(stats).toEqual({ points: 0, draws: 0, changed: true })
})
