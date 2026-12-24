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
  await expect(field.locator('[data-ls-slice], [data-neui-rails]')).toHaveCount(0)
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
    const overlay = page.locator('canvas[data-neui-landscape-auto]')
    await expect.poll(() => overlay.evaluate(node => (node as HTMLCanvasElement).width)).toBe(390)

    // Cross both sticky thresholds in both directions. Read the first frame after each scroll.
    for (const [id, start, steps] of [
      ['projects', 0, [64, 170, 212, 242, 260, 145]],
      ['channels', 750, [790, 840, 880, 910, 780]],
    ] as const) {
      await page.evaluate(y => window.scrollTo(0, y), start)
      const field = page.locator('#' + id)
      await field.locator('header canvas[data-ls-slice=top]').waitFor()
      await field.locator('footer canvas[data-ls-slice=bottom]').waitFor()
      await field.locator(':scope > [data-neui-rails] canvas[data-ls-slice=sides]').waitFor()
      const samples = await field.evaluate(async (ridge, positions) => {
        const overlay = document.querySelector<HTMLCanvasElement>('canvas[data-neui-landscape-auto]')!
        const clip = ridge.querySelector(':scope > [data-neui-rails]')!
        const sides = clip.querySelector<HTMLCanvasElement>('canvas[data-ls-slice=sides]')!
        const top = ridge.querySelector<HTMLCanvasElement>('header canvas[data-ls-slice=top]')!
        const bottom = ridge.querySelector<HTMLCanvasElement>('footer canvas[data-ls-slice=bottom]')!
        const copy = document.createElement('canvas')
        copy.width = copy.height = 5
        const ctx = copy.getContext('2d')!
        ctx.globalCompositeOperation = 'copy'
        const alpha = (canvas: HTMLCanvasElement, x: number, y: number) => {
          const box = canvas.getBoundingClientRect()
          ctx.drawImage(canvas, box.left - x + 2.5, box.top - y + 2.5, box.width, box.height)
          const data = ctx.getImageData(0, 0, 5, 5).data
          let peak = 0
          for (let i = 3; i < data.length; i += 4) peak = Math.max(peak, data[i])
          return peak
        }
        const samples = []
        for (const y of positions) {
          await new Promise<void>(resolve => {
            window.addEventListener('scroll', () => requestAnimationFrame(() => resolve()), { once: true })
            window.scrollTo(0, y)
          })
          const root = ridge.getBoundingClientRect()
          const label = ridge.querySelector('.neui-caption')!.getBoundingClientRect()
          const headY = label.top + label.height / 2
          const footY = ridge.querySelector('footer')!.getBoundingClientRect().bottom
          const rail = sides.getBoundingClientRect()
          const bounds = clip.getBoundingClientRect()
          const from = Math.max(bounds.top, rail.top)
          const to = Math.min(bounds.bottom, rail.bottom)
          const a = top.getBoundingClientRect().bottom
          const b = bottom.getBoundingClientRect().top
          const seam = to > from ? Math.max(Math.abs(a - from), Math.abs(b - to)) : Math.abs(a - b)
          const gap = alpha(top, label.left + label.width / 2, headY)
          const probes: [HTMLCanvasElement, number, number][] = [
            [top, label.right + 18, headY], [bottom, root.left + root.width / 2, footY],
          ]
          if (to > from + 1) {
            probes.push([sides, root.left, (from + to) / 2], [sides, root.right, (from + to) / 2])
          }
          const edges = probes.map(([canvas, x, y]) => alpha(canvas, x, y))
          const duplicate = Math.max(...probes.map(([, x, y]) => alpha(overlay, x, y)))
          samples.push({ y, gap, seam, edges, duplicate })
        }
        return samples
      }, steps)
      for (const { y, gap, seam, edges, duplicate } of samples) {
        const where = id + ' at scrollY=' + y
        expect(gap, where).toBe(0)
        expect(seam, where).toBeLessThanOrEqual(1)
        expect(Math.min(...edges), where).toBeGreaterThan(50)
        expect(duplicate, where).toBe(0)
      }
    }
  })
}

test('resizing a padded scrollport keeps the rails between the sticky corners', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(url)
  const form = page.locator('.digest-form')
  await form.evaluate(node => {
    const port = document.createElement('div')
    port.style.cssText = 'height:420px; overflow:auto; padding:16px; margin-inline:-16px'
    node.replaceWith(port)
    port.append(node)
  })
  const field = page.locator('#projects')
  await field.locator('footer button').press('Enter')
  await expect(field.getByRole('searchbox')).toBeFocused()
  for (const height of [420, 530]) {
    await form.evaluate((node, size) => {
      const port = node.parentElement!
      port.style.height = size + 'px'
      port.scrollTop = 3200
    }, height)
    await expect.poll(() => field.evaluate(node => {
      const bounds = (part: string) => node.querySelector('[data-ls-slice=' + part + ']')!.getBoundingClientRect()
      const sides = bounds('sides')
      return sides.height > 0
        ? Math.max(Math.abs(sides.top - bounds('top').bottom), Math.abs(sides.bottom - bounds('bottom').top))
        : Infinity
    })).toBeLessThan(1)
  }
})

test('the browser carries a Ridge with the page without delivering scroll events to JS', async ({ page }) => {
  await page.addInitScript(() => {
    window.addEventListener('scroll', event => event.stopImmediatePropagation(), true)
  })
  await page.goto(url)
  const field = page.locator('#priority')
  await field.locator('header canvas[data-ls-slice=top]').waitFor()
  const anchors = await page.evaluate(() => CSS.supports('position-anchor', '--ls-focus'))
  if (anchors) {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await field.locator('footer button').last().focus()
    await expect(page.locator('[data-neui-landscape-auto]')).toHaveCSS('position-anchor', '--ls-focus')
  }
  await page.evaluate(async () => {
    await document.fonts.ready
    // A pending frame or an intersection observer could otherwise redraw the
    // overlay even with no scroll listener. Drain startup and freeze JS frames.
    const frame = window.requestAnimationFrame.bind(window)
    await new Promise(frame)
    await new Promise(frame)
    window.requestAnimationFrame = () => 0
    await new Promise(frame)
  })

  // Inspect the composited page at the actual caption and footer coordinates.
  const scan = async (scrollY: number) => {
    const target = await field.evaluate((node, y) => {
      window.scrollTo(0, y)
      const label = node.querySelector('.neui-caption')!.getBoundingClientRect()
      const foot = node.querySelector('footer')!.getBoundingClientRect()
      return [label.top + label.height / 2, foot.bottom]
    }, scrollY)
    const png = await page.screenshot()
    return page.evaluate(async ({ pixels, target }) => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + pixels
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, 0, 0)
      // Between the label and corner, both lips contrast with the flat background.
      const edges = target.map(y => {
        const band = ctx.getImageData(265, Math.round(y) - 3, 32, 6).data
        const rows = Array.from({ length: 6 }, (_, row) => {
          let sum = 0
          for (let i = 0; i < 32; i++) sum += band[(row * 32 + i) * 4 + 1]
          return sum / 32
        })
        return Math.max(...rows) - Math.min(...rows)
      })
      // A focused footer lights up both sides just above the lower corners.
      const light = [14, 372].map(x => {
        const strip = ctx.getImageData(x, Math.round(target[1]) - 44, 5, 14).data
        let peak = 0
        for (let i = 0; i < strip.length; i += 4) peak = Math.max(peak, strip[i] - strip[i + 2])
        return peak
      })
      return { edges, light }
    }, { pixels: png.toString('base64'), target })
  }
  for (const y of [0, 87, 190, 43]) {
    const { edges, light } = await scan(y)
    expect(Math.min(...edges), 'scrollY=' + y).toBeGreaterThan(45)
    if (anchors) expect(Math.min(...light), 'lamp at scrollY=' + y).toBeGreaterThan(20)
  }
})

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
    // Measure the exact lamp centres on the uncut path. The emission-only
    // overlay has a diffuse fringe that bends around the top corners.
    const ridge = entry.closest('.neui-ridge')!
    const style = getComputedStyle(ridge)
    const value = (key: string) => parseFloat(style.getPropertyValue('--ls-' + key))
    const bounds = ridge.getBoundingClientRect()
    const top = bounds.top + value('inset-top')
    const bottom = bounds.bottom - value('inset-bottom')
    const radius = parseFloat(style.borderTopLeftRadius)
    const straight = bounds.width - 2 * radius
    const arc = Math.PI * radius / 2
    const length = 2 * (straight + bottom - top - 2 * radius + 2 * arc)
    const middle = (n: number) => length * (value('lamp-' + n + '-at') + value('lamp-' + n + '-len') / 2) / 100
    const targets = [middle(1) - straight, length - middle(2)].map(d => top + radius + d - arc - center)

    // Check both rendered filaments too, in the first frame after the scroll.
    const width = 32
    const emitted = [0, copy.width - width].map(x => {
      const pixels = ctx.getImageData(x, 0, width, copy.height).data
      let total = 0, count = 0
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] - pixels[i + 2] <= 29 || pixels[i + 3] <= 100) continue
        total += Math.floor(i / (width * 4)) + 0.5
        count++
      }
      return count ? total / count - center : copy.height
    })
    return { targets, emitted }
  }, scroll)
  await expect.poll(async () => Math.max(...(await offsets(0)).emitted.map(Math.abs))).toBeLessThan(2)
  for (const y of [326, 570, 326]) {
    const { targets, emitted } = await offsets(y)
    expect(Math.max(...targets.map(Math.abs))).toBeLessThan(0.1)
    expect(Math.max(...emitted.map(Math.abs))).toBeLessThan(2)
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
