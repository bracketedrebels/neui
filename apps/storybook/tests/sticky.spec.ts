import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 390, height: 758 } })

test('native sticky ends join both side walls before solving and release on short results', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }))
  await page.goto('./iframe.html?id=utilities-kit--sticky&viewMode=story')
  const field = page.locator('.digest-sticky')
  await expect(field.locator(':scope > label')).toHaveCount(144)
  await expect(field.locator(':scope > *')).toHaveCount(146)
  await expect(page.locator('canvas')).toHaveCount(1)
  await page.evaluate(() => document.fonts.ready)
  const footer = field.locator('footer')
  await expect(footer).toBeVisible({ timeout: 15000 })
  const background = await footer.evaluate(node => getComputedStyle(node, '::after').backgroundImage)
  expect(background).toBe('none')
  await expect(page.locator('.ls')).toHaveCount(1)
  const verify = async (top: boolean, bottom: boolean) => {
    await expect.poll(() => field.evaluate(async section => {
      const head = section.querySelector('header')!.getBoundingClientRect()
      const footer = section.querySelector('footer')!
      const foot = footer.getBoundingClientRect()
      const label = section.querySelector('header label')!.getBoundingClientRect()
      const layer = document.querySelector('canvas')!
      const copy = document.createElement('canvas')
      copy.width = innerWidth
      copy.height = innerHeight
      const ctx = copy.getContext('2d')!
      ctx.drawImage(layer, 0, 0, innerWidth, innerHeight)
      const x = head.right - 72
      const pixels = ctx.getImageData(0, 0, innerWidth, innerHeight).data
      const ink = (x: number, y: number) => pixels[4 * (Math.round(y) * innerWidth + Math.round(x)) + 3] > 4
      const near = [-2, -1, 0, 1, 2]
      const cross = (x: number, y: number) => near.some(d => ink(x, y + d))
      const walls = [head.left, head.right].every(x => {
        for (let y = head.bottom - 5; y < foot.top + 5; y++) {
          if (!near.some(d => ink(x + d, y))) return false
        }
        return true
      })
      return {
        top: head.top === 40, bottom: foot.bottom === innerHeight - 12, walls,
        ends: cross(x, head.top) && cross(x, foot.bottom),
        open: !cross(label.left + 24, head.top) && !cross(x, head.bottom) && !cross(x, foot.top),
      }
    })).toEqual({ top, bottom, walls: true, ends: true, open: true })
  }
  await verify(false, true)
  for (const y of [3200, 6600, 1800]) {
    await page.evaluate(offset => scrollTo(0, offset), y)
    await verify(true, true)
  }
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  await verify(true, false)
  await page.evaluate(() => scrollBy(0, -100))
  await verify(true, true)
  await page.evaluate(() => scrollTo(0, 3200))
  await verify(true, true)
  const row = field.locator(':scope > label').nth(60)
  await row.locator('input').focus()
  await expect.poll(() => field.evaluate(node => parseFloat(node.style.getPropertyValue('--ls-lamp-1-len')))).toBeGreaterThan(1)
  await page.locator('#sticky-search').fill('Атлас · Поиск')
  await expect(field.locator(':scope > label')).toHaveCount(1)
  await page.locator('#sticky-search').blur()
  await verify(false, false)
  await field.locator(':scope > label').click()
  await expect(field.locator('output')).toContainText('3 из 144')
  await field.locator('button').click()
  await expect(field.locator('output')).toContainText('0 из 144')
})

for (const id of ['projects', 'priority']) {
  test('the virtual ' + id + ' contour follows the visible viewport and releases on close', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }))
    await page.goto('./iframe.html?id=utilities-kit--form&viewMode=story')
    const field = page.locator('#' + id)
    const trigger = field.locator('footer button').first()
    await trigger.press('Enter')
    await expect(field.locator('.neui-catalog')).toHaveCSS('height', '8064px')
    await field.evaluate(node => scrollBy(0, node.getBoundingClientRect().top + 2800))
    const canvas = page.locator('canvas.digest-material')
    await expect(canvas).toHaveClass(/digest-pinned/)
    await expect(canvas).toHaveCount(1)
    for (const hidden of [0, 67, 24, 0]) {
      await page.evaluate(h => {
        const visual = window.visualViewport!
        Object.defineProperty(visual, 'height', { configurable: true, value: innerHeight - h })
        visual.dispatchEvent(new Event('resize'))
      }, hidden)
      await expect.poll(() => field.evaluate(section => {
        const head = section.querySelector('header')!.getBoundingClientRect()
        const label = section.querySelector('.neui-caption')!.getBoundingClientRect()
        const foot = section.querySelector('footer')!.getBoundingClientRect()
        const layer = document.querySelector('canvas.digest-material') as HTMLCanvasElement
        const rect = layer.getBoundingClientRect()
        const copy = document.createElement('canvas')
        copy.width = innerWidth
        copy.height = innerHeight
        const ctx = copy.getContext('2d')!
        ctx.drawImage(layer, rect.left, rect.top, rect.width, rect.height)
        const ink = (y: number) => ctx.getImageData(head.right - 72, y - 2, 1, 5).data.some((v, i) => i % 4 === 3 && v > 4)
        return {
          caption: Math.abs(label.bottom - head.top) < 1,
          footer: Math.abs(foot.bottom - window.visualViewport!.height + 12) < 1,
          frame: ink(head.top) && ink(foot.bottom),
        }
      })).toEqual({ caption: true, footer: true, frame: true })
    }
    expect(await field.locator('[data-choice-index]').count()).toBeLessThan(45)
    await trigger.click()
    await expect(field).toHaveClass(/ls-sticky/)
    await expect(canvas).not.toHaveClass(/digest-pinned/)
    await expect(trigger).toBeInViewport()
  })
}

test('short fields pin in both directions and leave as a capsule without changing layout', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-kit--form&viewMode=story')
  await page.evaluate(() => document.fonts.ready)
  const field = page.locator('#channels')
  await expect(field).toHaveClass(/ls-sticky/)
  await expect(page.locator('.neui-ridge:not(.ls-sticky)')).toHaveCount(0)
  const original = await field.evaluate(node => node.getBoundingClientRect().height)
  for (const y of [600, 670, 700, 600, 0, -70, -100, -70, 0]) {
    await field.evaluate((node, top) => scrollBy(0, node.getBoundingClientRect().top - top), y)
    await expect.poll(() => field.evaluate((node, height) => {
      const css = getComputedStyle(node)
      const rect = node.getBoundingClientRect()
      const upper = node.querySelector('header')!.getBoundingClientRect()
      const lower = node.querySelector('footer')!.getBoundingClientRect()
      const min = parseFloat(css.borderTopRightRadius) * 2
      const top = Math.max(rect.top, Math.min(40, rect.bottom - min))
      const bottom = Math.min(rect.bottom, Math.max(innerHeight - 12, rect.top + min))
      return Math.max(Math.abs(height - rect.height), Math.abs(upper.top - top), Math.abs(lower.bottom - bottom),
        Math.abs(Math.max(rect.top, parseFloat(css.getPropertyValue('--ls-sticky-top'))) - top),
        Math.abs(Math.min(rect.bottom, innerHeight - parseFloat(css.getPropertyValue('--ls-sticky-bottom'))) - bottom))
    }, original)).toBeLessThan(1)
  }
})

test('pinned focus stays on the same arc during scroll and reversals', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-kit--form&viewMode=story')
  const field = page.locator('#projects')
  const action = field.locator('footer button')
  await action.press('Enter')
  await expect(field.locator('.neui-catalog')).toHaveCSS('height', '8064px')
  await page.evaluate(() => scrollTo(0, 2000))
  await expect(page.locator('canvas.digest-material')).toHaveClass(/digest-pinned/)
  for (const control of [field.getByRole('searchbox'), action]) {
    await control.evaluate((node: HTMLElement) => node.focus({ preventScroll: true }))
    await expect(control).toBeFocused()
    const result = await field.evaluate(async node => {
      const next = () => new Promise(requestAnimationFrame)
      await next()
      await next()
      await Promise.allSettled(node.getAnimations().map(motion => motion.finished))
      const css = getComputedStyle(node)
      const read = () => ['1-at', '2-at', '1-len', '2-len'].map(key => parseFloat(css.getPropertyValue('--ls-lamp-' + key)))
      const initial = read()
      let drift = 0
      for (const delta of [30, 70, 110, -18, -95, -60, 42]) {
        scrollBy(0, delta)
        await next()
        await next()
        drift = Math.max(drift, ...read().map((n, i) => Math.abs(initial[i] - n)))
      }
      return { drift, span: initial[2] }
    })
    expect(result.span).toBeGreaterThan(1)
    expect(result.drift).toBeLessThan(0.01)
  }
})

test('a focused row beyond either edge stays collapsed without restarting the lamp transition', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-kit--form&viewMode=story')
  const field = page.locator('#projects')
  await field.locator('footer button').press('Enter')
  await expect(field.locator('.neui-catalog')).toHaveCSS('height', '8064px')
  await page.evaluate(() => scrollTo(0, 2300))
  const row = field.locator('[data-choice-index="44"] input')
  await row.evaluate((el: HTMLInputElement) => el.focus({ preventScroll: true }))
  await expect(row).toBeFocused()
  await expect.poll(() => field.evaluate(el => parseFloat(getComputedStyle(el).getPropertyValue('--ls-lamp-1-len')))).toBeGreaterThan(1)
  for (const y of [3100, 1600]) {
    const samples = await field.evaluate(async (el, y) => {
      const css = getComputedStyle(el)
      const next = () => new Promise(requestAnimationFrame)
      const values = []
      for (const delta of [0, 32, 72, 50, 0]) {
        scrollTo(0, y + delta)
        await next()
        await next()
        values.push(['1-at', '2-at', '1-len', '2-len'].map(key => parseFloat(css.getPropertyValue('--ls-lamp-' + key))))
      }
      return values
    }, y)
    for (const sample of samples) {
      expect(sample.slice(2)).toEqual([0, 0])
      expect(sample).toEqual(samples[0])
    }
    await expect(row).toBeFocused()
  }
})

test('keyboard pan moves sticky controls without painting over adjacent fields', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-kit--form&viewMode=story')
  await expect(page.locator('.digest-perf')).toHaveCount(0)
  await page.locator('#tags input:not([type=hidden])').focus()
  const field = page.locator('#priority.ls-sticky')
  await field.evaluate(node => scrollBy(0, node.getBoundingClientRect().top - 223))
  for (const [offsetTop, height] of [[160, 390], [0, 390], [0, 758]]) {
    const metrics = await field.evaluate((node, viewport) => {
      const visual = window.visualViewport!
      Object.defineProperties(visual, {
        offsetTop: { configurable: true, value: viewport.offsetTop },
        height: { configurable: true, value: viewport.height },
      })
      visual.dispatchEvent(new Event('resize'))
      const header = node.querySelector('header')!
      const footer = node.querySelector('footer')!
      return [
        getComputedStyle(header).top, getComputedStyle(footer).bottom,
        getComputedStyle(header, '::after').top, getComputedStyle(footer, '::after').bottom,
      ]
    }, { offsetTop, height })
    expect(metrics).toEqual([(40 + offsetTop) + 'px', (770 - offsetTop - height) + 'px', '-40px', '-12px'])
  }
})

test('opt-in form meter retains both disclosure measurements', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-kit--form&viewMode=story&perf=1')
  const meter = page.locator('.digest-perf')
  const button = page.locator('#projects footer button')
  await expect(meter).toHaveText(/WebGPU|WebGL 2|CPU/)
  await button.click()
  await expect(meter).toHaveText(/Раскрыть [\d.]+\/[\d.]+/)
  await button.click()
  await expect(meter).toHaveText(/Раскрыть .*\nСвернуть [\d.]+\/[\d.]+/)
})

test('one continuous scroll reports both sides of the navigation boundary', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-kit--form&viewMode=story&perf=1')
  const meter = page.locator('.digest-perf')
  await expect(meter).toHaveText(/WebGPU|WebGL 2|CPU/)
  await page.evaluate(async () => {
    const bottom = document.querySelector('.digest-nav')!.getBoundingClientRect().bottom
    for (const fraction of [.25, .75, 1.25, 1.5]) {
      await new Promise(requestAnimationFrame)
      scrollTo(0, bottom * fraction)
    }
  })
  await expect(meter).toHaveText(/Шапка .*\nНиже /)
})
