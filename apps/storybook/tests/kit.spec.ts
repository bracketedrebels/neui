import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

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
      Math.abs(section.top + parseFloat(style.getPropertyValue('--ls-inset-top')) - label.bottom),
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
      top: Math.round(rect.top + parseFloat(style.getPropertyValue('--ls-inset-top')) - baseline),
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

test('expanding a warm catalogue reuses the corner images throughout both transitions', async ({ page }) => {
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
  await expect(field).not.toHaveClass(/ls-gap|ls-freeze/)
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

    // Exercise both sticky thresholds in both directions. Check what the
    // browser actually composited, including the joins between all three images.
    for (const id of ['projects', 'channels']) {
      const field = page.locator('#' + id)
      const origin = await field.evaluate(node => Math.round(node.getBoundingClientRect().top + scrollY))
      await page.evaluate(y => window.scrollTo(0, y), origin - 150)
      await expectNativeFrame(field)
      for (const offset of [-120, -40, -20, 0, 30, 55, -65]) {
        const y = origin + offset
        const duplicate = await page.evaluate(async y => {
          await new Promise<void>(resolve => {
            window.addEventListener('scroll', () => requestAnimationFrame(() => resolve()), { once: true })
            window.scrollTo(0, y)
          })
          const overlay = document.querySelector<HTMLCanvasElement>('canvas[data-neui-landscape-auto]')!
          const copy = document.createElement('canvas')
          copy.width = overlay.width
          copy.height = overlay.height
          const ctx = copy.getContext('2d')!
          ctx.drawImage(overlay, 0, 0)
          return ctx.getImageData(0, 0, copy.width, copy.height).data.some((v, i) => i % 4 === 3 && v > 0)
        }, y)
        expect(duplicate, id + ' at scrollY=' + y).toBe(false)
        await checkFramePixels(field)
      }
    }
  })
}

test.describe('fractional device pixels', () => {
  test.use({ deviceScaleFactor: 2.25 })

  test('a generated cap meets the side without a translucent line', async ({ page }) => {
    await page.goto(url)
    const field = page.locator('#tags')
    await page.evaluate(() => document.fonts.ready)
    await expect(field).toHaveCSS('--ls-frame-bottom', /url\(.*data:image\/png/)
    const png = await page.screenshot()
    const ratio = await field.evaluate(async (node, pixels) => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + pixels
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, 0, 0)
      const rect = node.getBoundingClientRect()
      const join = rect.bottom - parseFloat(getComputedStyle(node).borderBottomLeftRadius)
      const x = Math.round(rect.left * devicePixelRatio)
      const y = Math.round(join * devicePixelRatio)
      const contrast = (row: number) => {
        const band = ctx.getImageData(x - 5, row, 12, 1).data.filter((_, i) => i % 4 === 1)
        return Math.max(...band) - Math.min(...band)
      }
      return Math.min(...[-2, -1, 0, 1, 2].map(d => contrast(y + d))) / contrast(y - 8)
    }, png.toString('base64'))
    expect(ratio).toBeGreaterThan(0.75)
  })
})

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
  const search = field.getByRole('searchbox')
  await expect(search).toBeFocused()
  await search.blur()
  await expectNativeFrame(field)
  for (const height of [420, 530]) {
    const span = await form.evaluate((node, size) => {
      const port = node.parentElement!
      port.style.height = size + 'px'
      port.scrollTop = 3200
      const top = node.querySelector('#projects header')!.getBoundingClientRect().top
      return node.querySelector('#projects footer')!.getBoundingClientRect().bottom - top
    }, height)
    expect(span).toBeCloseTo(height - 2 * (16 + 14))
    await checkFramePixels(field)
  }
})

test('the 144-item list stays flush with both ends between scroll events in either direction', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const pause = await pausableScroll(page)
  await page.goto(url)
  const field = page.locator('#projects')
  await field.locator('footer button').press('Enter')
  const search = field.getByRole('searchbox')
  await expect(search).toBeFocused()
  await search.blur()
  await expect(field.locator('.neui-catalog')).toHaveCSS('height', '9216px')
  // Make even a one-row gap in the virtual window observable, independent of text.
  await page.addStyleTag({ content: '#projects .neui-catalog .neui-row { box-shadow: inset 4px 0 lime; border-radius: 0 }' })
  await page.evaluate(() => window.scrollTo(0, 3500))
  await expect(field.locator('[data-choice-index="54"]')).toBeVisible()
  await expectNativeFrame(field)
  await pause()
  for (const y of [3500, 3560, 3500, 3440]) {
    await page.evaluate(y => window.scrollTo(0, y), y)
    expect(await page.evaluate(() => scrollY)).toBe(y)
    await checkFramePixels(field, { rows: true })
  }
})

test('the class alone pins both ends of a plain list, including during a viewport change', async ({ page }) => {
  const pause = await pausableScroll(page)
  await page.goto('./iframe.html?id=utilities-kit--frame&viewMode=story')
  const field = page.locator('.neui-ridge')
  await expect(field).toHaveCSS('--ls-frame-sides', /url\(.*data:image\/png/)
  await expect(field.locator(':scope > label')).toHaveCount(144)
  await expect(field.locator(':scope > :not(label)')).toHaveCount(0)
  await page.evaluate(() => window.scrollTo(0, 3200))
  await expect.poll(() => field.evaluate(node => {
    const box = node.getBoundingClientRect()
    const style = getComputedStyle(node)
    return Math.max(Math.abs(box.top + parseFloat(style.getPropertyValue('--ls-inset-top')) - 14),
      Math.abs(box.bottom - parseFloat(style.getPropertyValue('--ls-inset-bottom')) - innerHeight + 14))
  })).toBeLessThan(1)
  await pause()
  for (const [height, y] of [[844, 3300], [898, 4600], [844, 3000]]) {
    await page.setViewportSize({ width: 390, height })
    await page.evaluate(y => window.scrollTo(0, y), y)
    await checkFramePixels(field, { bare: true })
    expect(await field.evaluate(node =>
      [6, innerHeight - 6].every(y => document.elementFromPoint(innerWidth / 2, y) === node),
    )).toBe(true)
  }
})

test('the focused footer and its light move together while the mobile toolbar changes height', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const pause = await pausableScroll(page)
  await page.goto(url)
  const field = page.locator('#projects')
  const trigger = field.locator('footer button')
  await trigger.press('Enter')
  await expect(field.getByRole('searchbox')).toBeFocused()
  await page.evaluate(() => window.scrollTo(0, 3600))
  await trigger.focus()
  await expectNativeFrame(field)
  const overlay = page.locator('[data-neui-landscape-auto]')
  if (!await page.evaluate(() => CSS.supports('position-anchor', '--ls-focus'))) return
  await expect(overlay).toHaveCSS('position-anchor', '--ls-focus')
  await pause()
  const snapshot = (await overlay.boundingBox())!
  for (const height of [898, 820, 844]) {
    await page.setViewportSize({ width: 390, height })
    // The resize command can resolve before Chromium presents the new size.
    // Inspect the composited pixels first, with JS frames still suspended.
    await checkFramePixels(field, { lamps: true })
    const box = (await overlay.boundingBox())!
    expect(box.height).toBe(snapshot.height)
    expect(box.y - snapshot.y).toBeCloseTo(height - 844)
  }
})

test('the browser carries a Ridge with the page without delivering scroll events to JS', async ({ page }) => {
  const pause = await pausableScroll(page)
  await page.goto(url)
  const field = page.locator('#priority')
  await expectNativeFrame(field)
  const anchors = await page.evaluate(() => CSS.supports('position-anchor', '--ls-focus'))
  if (anchors) {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await field.locator('footer button').last().focus()
    await expect(page.locator('[data-neui-landscape-auto]')).toHaveCSS('position-anchor', '--ls-focus')
  }
  await pause()

  for (const y of [0, 87, 190, 43]) {
    await page.evaluate(y => window.scrollTo(0, y), y)
    await checkFramePixels(field, { lamps: anchors })
  }
})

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
  await expect.poll(lengths).toEqual([64, 64, 64, 64])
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
  await field.locator('footer button').focus()
  await expect.poll(lengths).toEqual([44, 44, 44, 44])
  expect(await page.evaluate(() => scrollY)).toBe(start)
  expect((await transitions.jsonValue()).sort()).toEqual(['--ls-lamp-1-len', '--ls-lamp-2-len'])
  await page.locator('.digest').evaluate(el => el.setAttribute('data-theme', 'light'))
  await field.getByRole('searchbox').focus()
  await expect.poll(lengths).toEqual([48, 48, 48, 48])
  await row.focus()
  await expect.poll(lengths).toEqual([64, 64, 64, 64])
  await field.evaluate(node => node.style.setProperty('--neui-band', '22px'))
  await expect.poll(lengths).toEqual([64, 64, 22, 22])
})

test('between scroll events a moving row carries the light only as far as each tangent', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const pause = await pausableScroll(page)
  const { field, overlay } = await focusProject(page)
  if (!await page.evaluate(() => CSS.supports('animation-timeline', 'scroll(root y)') &&
    CSS.supports('animation-range', '0px 1px') && CSS.supports('position-anchor', '--ls-focus'))) return
  await expect(overlay).toHaveAttribute('data-neui-light-travel', '')
  await pause()
  const { start, min, max } = await field.evaluate(node => {
    const radius = parseFloat(getComputedStyle(node).borderTopRightRadius)
    const top = node.querySelector('.neui-caption')!.getBoundingClientRect().bottom
    const bottom = node.querySelector('footer')!.getBoundingClientRect().bottom
    const row = document.activeElement!.closest('.neui-row')!.getBoundingClientRect()
    return { start: scrollY, min: top + radius - row.top, max: bottom - radius - row.bottom }
  })
  for (const shift of [56, 520, -56, -520, 0]) {
    await page.evaluate(y => window.scrollTo(0, y), start - shift)
    await expect.poll(async () => (await overlay.boundingBox())!.y).toBeCloseTo(Math.max(min, Math.min(max, shift)), 0)
  }
})

test('a curved light stays on the pinned end and reattaches on the straight', async ({ page }) => {
  const pause = await pausableScroll(page)
  const { row, overlay } = await focusProject(page)
  if (!await page.evaluate(() => CSS.supports('position-anchor', '--ls-focus'))) return
  await expect(overlay).toHaveCSS('position-anchor', '--ls-focus')
  const move = (y: number) => row.evaluate((node, at) => {
    const rect = node.closest('.neui-row')!.getBoundingClientRect()
    window.scrollBy(0, rect.top + rect.height / 2 - at)
  }, y)
  await move(80)
  await expect(overlay).toHaveCSS('position-anchor', 'normal')
  await move(470)
  await expect(overlay).toHaveCSS('position-anchor', '--ls-focus')
  await move(806)
  await expect(overlay).toHaveCSS('position-anchor', 'normal')
  await pause()
  await page.evaluate(() => window.scrollBy(0, -56))
  await expect.poll(async () => (await overlay.boundingBox())!.y).toBeCloseTo(0, 0)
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
    const radius = parseFloat(style.borderTopRightRadius)
    const straight = bounds.width - radius
    const arc = Math.PI * radius / 2
    const length = 2 * (bounds.width + bottom - top) - 6 * radius + 3 * arc
    const middle = (n: number) => length * (value('lamp-' + n + '-at') + value('lamp-' + n + '-len') / 2) / 100
    const targets = [middle(1) - straight - arc + radius, length - middle(2)].map(d => top + d - center)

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

async function expectNativeFrame(field: Locator) {
  await expect(field).toHaveClass(/ls-freeze/)
  for (const part of ['top', 'sides', 'bottom']) {
    await expect(field).toHaveCSS('--ls-frame-' + part, /url\(.*data:image\/png/)
  }
  await expect(field.locator('canvas, [data-neui-rails]')).toHaveCount(0)
  await expect(field.locator(':scope > header:first-child')).toHaveCount(1)
  await expect(field.locator(':scope > footer:last-child')).toHaveCount(1)
}

async function focusProject(page: Page) {
  await page.goto(url)
  const field = page.locator('#projects')
  await field.locator('footer button').press('Enter')
  await expect(field.getByRole('searchbox')).toBeFocused()
  await expect(field.locator('.neui-catalog')).toHaveCSS('height', '9216px')
  await page.evaluate(() => window.scrollTo(0, 2650))
  const row = field.locator('[data-choice-index="44"] input')
  await row.evaluate((node: HTMLInputElement) => node.focus({ preventScroll: true }))
  await expect(row).toBeFocused()
  return { field, row, overlay: page.locator('[data-neui-landscape-auto]') }
}

async function pausableScroll(page: Page) {
  await page.addInitScript(() => {
    let paused = false
    window.addEventListener('scroll', event => { if (paused) event.stopImmediatePropagation() }, true)
    window.addEventListener('pause-scroll', () => { paused = true })
  })
  return () => page.evaluate(async () => {
    await document.fonts.ready
    // Drain startup callbacks, then prevent scroll listeners and JS frames
    // from repairing a misaligned frame before the screenshot.
    const frame = window.requestAnimationFrame.bind(window)
    await new Promise(frame)
    await new Promise(frame)
    window.dispatchEvent(new Event('pause-scroll'))
    window.requestAnimationFrame = () => 0
    await new Promise(frame)
  })
}

async function checkFramePixels(field: Locator, options: { rows?: boolean; lamps?: boolean; bare?: boolean } = {}) {
  const png = await field.page().screenshot()
  const sample = await field.evaluate(async (node, { pixels, rows, lamps, bare }) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + pixels
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    const green = (x: number, y: number) => data[(Math.round(x) + Math.round(y) * canvas.width) * 4 + 1]
    // The groove has a dark and a bright lip on a uniform surface.
    const contrast = (x: number, y: number, vertical = false) => {
      const band = [-3, -2, -1, 0, 1, 2, 3].map(d => vertical ? green(x + d, y) : green(x, y + d))
      return Math.max(...band) - Math.min(...band)
    }
    const bounds = (selector: string) => node.querySelector(selector)!.getBoundingClientRect()
    const { left, right } = node.getBoundingClientRect()
    const label = bare ? null : bounds('.neui-caption')
    const top = label ? Math.round(label.bottom) : 14
    const bottom = bare ? canvas.height - 14 : Math.round(bounds('footer').bottom)
    const radius = Math.ceil(parseFloat(getComputedStyle(node).borderTopRightRadius))
    const gap = label ? contrast(label.right + 4, top) : 0
    const caps = [contrast(label ? label.right + 18 : (left + right) / 2, top), contrast((left + right) / 2, bottom)]
    let holes = 0, overhang = 0, missing = 0, spill = 0
    const light = []
    for (const x of [left, right]) {
      if (lamps) {
        // A focused footer lights up both sides just above the lower corners.
        const strip = ctx.getImageData(x - 2, bottom - 44, 5, 14).data
        let peak = 0
        for (let i = 0; i < strip.length; i += 4) peak = Math.max(peak, strip[i] - strip[i + 2])
        light.push(peak)
        continue
      }
      for (let y = top + radius; y < bottom - radius; y++) {
        if (contrast(x, y, true) < 30) holes++
      }
      for (let d = -4; d <= 8; d++) {
        // The first glyph now sits directly above the left rail. Sample the
        // outside half of that rail to distinguish a leak from a letter.
        const above = label && x === left && d >= 0 ? x - 3 : x
        if (contrast(x, bottom + d, true) > 30 || contrast(above, top - d, true) > 30) overhang++
      }
    }
    if (rows) {
      const x = bounds('.neui-catalog .neui-row').left + 2
      const first = Math.round(bounds('header').bottom)
      const last = Math.round(bounds('footer').top)
      for (let y = 0; y < canvas.height; y++) {
        const marked = green(x, y) > 245
        if (y >= first && y < last) missing += Number(!marked)
        else spill += Number(marked)
      }
    }
    return { top, bottom, gap, caps, light, holes, overhang, missing, spill }
  }, { pixels: png.toString('base64'), ...options })
  if (options.lamps) expect(Math.min(...sample.light)).toBeGreaterThan(20)
  expect(Math.min(...sample.caps)).toBeGreaterThan(45)
  expect(sample).toMatchObject({ gap: 0, holes: 0, overhang: 0, missing: 0, spill: 0 })
}
