import { test, expect } from '@playwright/test'

test('the Landscape guide links all individual examples, including the combined playground', async ({ page }) => {
  await page.goto('./?path=/docs/utilities-landscape--docs')
  await expect(page.getByRole('heading', { name: 'Landscape', exact: true })).toBeVisible()
  await expect(page).toHaveTitle('Landscape · NEUI')
  await expect(page.getByRole('link', { name: 'NEUI on GitHub' })).toBeVisible()
  const menu = page.getByRole('combobox', { name: 'Example', exact: true })
  await expect(menu.locator('option')).toHaveCount(12)
  const keys = await menu.locator('option').evaluateAll((options) => options.map((o) => (o as HTMLOptionElement).value))
  const index = await (await page.request.get('./index.json')).json()
  expect(keys).toHaveLength(12)
  expect(index.entries['utilities-landscape--focus']).toBeUndefined()
  for (const key of keys) {
    const slug = key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
    expect(index.entries['utilities-landscape--' + slug]?.type).toBe('story')
  }
  await menu.selectOption('lightSource')
  const sources = page.getByRole('group', { name: /^Source / })
  await sources.nth(1).getByRole('slider', { name: /Start/ }).press('ArrowRight')
  const actor = page.locator('.neui-landscape')
  await expect(actor).toHaveCSS('--neui-light-at-2', '59%')
  await expect(actor).toHaveCSS('--neui-light-at', '9%')
  const second = sources.nth(1)
  await second.getByRole('slider', { name: 'Source width' }).press('ArrowRight')
  await expect(actor).toHaveCSS('--neui-light-width-2', '2.25px')
  await expect(actor).toHaveCSS('--neui-light-width', '2px')
  await second.getByRole('slider', { name: 'Length' }).press('Home')
  await expect(actor).toHaveCSS('--neui-light-length-2', '0%')
  await expect(actor).toHaveCSS('--neui-light-length', '22%')
  await page.getByLabel('Background colour').fill('#864060')
  await expect(page.locator('.ls-stage')).toHaveCSS('background-color', 'rgb(134, 64, 96)')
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

test('the utility reference renders Markdown tables with headers and formatted class names', async ({ page }) => {
  await page.goto('./?path=/docs/utilities-landscape--docs')
  const references = [
    {
      section: 'Figure utilities',
      headers: ['CSS property', 'Example class', 'Accepted values'],
      example: 'neui-elevation-(--value)',
    },
    {
      section: 'Source utilities',
      headers: ['CSS property', 'First source', 'Second source', 'Value'],
      example: 'neui-light-at-2-(--start-b)',
    },
    {
      section: 'Scene utilities',
      headers: ['CSS property', 'Class', 'Value'],
      example: 'neui-global-light-power-(--key-power)',
    },
  ]
  for (const { section, headers, example } of references) {
    const table = page.getByRole('region', { name: section, exact: true }).getByRole('table')
    await expect(table.getByRole('columnheader')).toHaveText(headers)
    await expect(table.getByRole('cell', { name: example, exact: true }).locator('code')).toBeVisible()
  }
  await page.setViewportSize({ width: 390, height: 844 })
  const sources = page.getByRole('region', { name: 'Source utilities', exact: true })
  expect(await sources.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('sliders drive real compiled utilities and the guide reports their actual inputs', async ({ page }) => {
  await page.goto('./iframe.html?viewMode=story&id=utilities-landscape--support')
  const actor = page.locator('.neui-landscape')
  const before = await actor.getAttribute('class')
  await page.getByRole('slider', { name: 'Elevation' }).press('ArrowRight')
  await expect(actor).toHaveCSS('--neui-elevation', '-11px')
  expect(await actor.getAttribute('class')).toBe(before)
  expect(await actor.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--neui-elevation'))).toBe('')
  const readout = page.getByRole('region', { name: 'Applied utilities' })
  await expect(readout.getByText('neui-elevation-(--value)', { exact: true }).first()).toBeVisible()
  await expect(readout.getByText('--value = -11px', { exact: true }).first()).toBeVisible()
  await page.getByRole('combobox', { name: 'Support' }).selectOption('suspended')
  await expect(actor).toHaveCSS('--neui-support', 'suspended')
})

test('the raised pair overlaps at two heights in all three presets', async ({ page }) => {
  await page.goto('./?path=/docs/utilities-landscape--docs')
  const menu = page.getByRole('combobox', { name: 'Example', exact: true })
  const actors = page.locator('.ls-actor')
  for (const example of ['overlap', 'shadows', 'playground']) {
    await menu.selectOption(example)
    await expect(actors.nth(0)).toHaveCSS('--neui-elevation', '18px')
    await expect(actors.nth(1)).toHaveCSS('--neui-elevation', '9px')
    const overlap = await actors.evaluateAll(([a, b]) => {
      const first = a.getBoundingClientRect()
      const second = b.getBoundingClientRect()
      return {
        width: Math.min(first.right, second.right) - Math.max(first.left, second.left),
        height: Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top),
      }
    })
    expect(overlap.width).toBeGreaterThan(0)
    expect(overlap.height).toBeGreaterThan(0)
  }
})

test('reset restores the shallow inner ring and raised bevel, and the bevel can still be recessed', async ({ page }) => {
  await page.goto('./?path=/docs/utilities-landscape--docs')
  const menu = page.getByRole('combobox', { name: 'Example', exact: true })
  const reset = page.getByRole('button', { name: 'Reset' })
  const actors = page.locator('.ls-actor')
  await menu.selectOption('nested')
  const depth = page.getByRole('slider', { name: 'Inner ring elevation' })
  await expect(depth).toHaveValue('-2')
  await depth.press('ArrowLeft')
  await expect(actors.nth(1)).toHaveCSS('--neui-elevation', '-3px')
  await reset.click()
  await expect(actors.nth(1)).toHaveCSS('--neui-elevation', '-2px')
  await menu.selectOption('bevel')
  const elevation = page.getByRole('slider', { name: 'Elevation' })
  const curvature = page.getByRole('slider', { name: 'Face curvature' })
  await expect(elevation).toHaveValue('12')
  await expect(curvature).toHaveValue('-0.5')
  await elevation.press('Home')
  await expect(actors).toHaveCSS('--neui-elevation', '-32px')
  await curvature.press('End')
  await reset.click()
  await expect(actors).toHaveCSS('--neui-elevation', '12px')
  await expect(actors).toHaveCSS('--neui-face-curvature', '-0.5')
})

test('the lit squircle face shades smoothly across its interior', async ({ page }) => {
  await page.goto('./iframe.html?viewMode=story&id=utilities-landscape--bevel')
  const actor = page.locator('.ls-actor')
  const curvature = page.getByRole('slider', { name: 'Face curvature' })
  for (const value of ['-0.5', '1']) {
    await curvature.fill(value)
    await expect(async () => {
      // Read the composited frame, including a WebGL canvas with a discarded drawing buffer.
      const pixels = (await actor.screenshot({ scale: 'css' })).toString('base64')
      const { contrast, largestStep } = await page.evaluate(async (png) => {
        const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0))
        const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
        const canvas = new OffscreenCanvas(image.width, image.height)
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(image, 0, 0)
        image.close()
        // Exclude the bevel and cast shadow. The corner origins and both diagonals are inside.
        const { data, width } = ctx.getImageData(18, 16, canvas.width - 36, canvas.height - 32)
        let low = 255, high = 0, largestStep = 0
        for (let i = 0; i < data.length; i += 4) {
          const red = data[i]
          low = Math.min(low, red)
          high = Math.max(high, red)
          if (i % (4 * width)) largestStep = Math.max(largestStep, Math.abs(red - data[i - 4]))
          if (i >= 4 * width) largestStep = Math.max(largestStep, Math.abs(red - data[i - 4 * width]))
        }
        return { contrast: high - low, largestStep }
      }, pixels)
      expect(contrast).toBeGreaterThan(3)
      expect(largestStep).toBeLessThan(5)
    }).toPass({ timeout: 5000 })
  }
})

test('lighting markers switch independently per figure and do not inherit from the stage', async ({ page }) => {
  await page.goto('./iframe.html?viewMode=story&id=utilities-landscape--shadows')
  const actors = page.locator('.ls-actor')
  const a = actors.nth(0), b = actors.nth(1)
  const cast = page.getByRole('checkbox', { name: 'Cast shadow' })
  const receive = page.getByRole('checkbox', { name: 'Receive light' })
  await page.locator('.ls-stage').evaluate(el => el.classList.add('neui-cast-shadow', 'neui-receive-light'))
  await expect(a).toHaveCSS('--neui-cast-shadow', 'on')
  await expect(b).toHaveCSS('--neui-receive-light', 'on')
  await cast.uncheck()
  await expect(a).not.toHaveClass(/neui-cast-shadow/)
  await expect(a).toHaveCSS('--neui-cast-shadow', 'off')
  await expect(a).toHaveCSS('--neui-receive-light', 'on')
  await expect(b).toHaveCSS('--neui-cast-shadow', 'on')
  await receive.uncheck()
  await expect(b).not.toHaveClass(/neui-receive-light/)
  await expect(b).toHaveCSS('--neui-receive-light', 'off')
  await expect(a).toHaveCSS('--neui-receive-light', 'on')
  await cast.check()
  await expect(a).toHaveClass(/\bneui-cast-shadow\b/)
  await expect(a).toHaveCSS('--neui-cast-shadow', 'on')
  await expect(b).toHaveCSS('--neui-receive-light', 'off')
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(b).toHaveCSS('--neui-receive-light', 'on')
})

test('the prepared symbol scales its drawing box past the old 108px limit', async ({ page }) => {
  await page.goto('./iframe.html?viewMode=story&id=utilities-landscape--glyph')
  const width = page.getByRole('slider', { name: 'Width', exact: true }),
    actor = page.locator('.neui-landscape')
  await width.press('End')
  await expect(actor).toHaveCSS('width', '224px')
  await expect(actor).toHaveCSS('height', '224px')
  await expect(actor).toHaveCSS('--neui-glyph', 'chevron')
  await width.press('Home')
  await expect(actor).toHaveCSS('width', '48px')
  await expect(actor).toHaveCSS('height', '48px')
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
      let low = 255, high = 0
      for (let i = 0; i < data.length; i += 16) {
        const brightness = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
        low = Math.min(low, brightness)
        high = Math.max(high, brightness)
      }
      return high - low
    })
  await expect.poll(painted).toBeGreaterThan(10)
  await page.getByLabel('Background colour').fill('#257a92')
  await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) =>
    Array.from(el.getContext('2d')!.getImageData(12, 12, 1, 1).data))).toEqual([37, 122, 146, 255])
  // Reassigning the bitmap dimensions clears its pixels even when the scene key is identical.
  await canvas.evaluate((el: HTMLCanvasElement) => { el.width = el.width })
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

for (const mode of ['default', 'CPU']) {
  test(`panning 256 figures reuses lighting and reveals new rows (${mode})`, async ({ page }) => {
    await page.addInitScript(mode => {
      if (mode === 'CPU') {
        const get = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (type: string, ...args: unknown[]) {
          return type === 'webgl2' ? null : Reflect.apply(get, this, [type, ...args])
        } as typeof get
      }
      const work = { maps: 0, presentations: 0, allocations: 0 }
      Object.assign(window, { scrollWork: work })
      const gl = WebGL2RenderingContext.prototype
      const draw = gl.drawArrays
      gl.drawArrays = function (...args) {
        if (this.getParameter(this.DRAW_FRAMEBUFFER_BINDING)) work.maps++
        else work.presentations++
        return draw.apply(this, args)
      }
      const storage = gl.renderbufferStorage
      gl.renderbufferStorage = function (...args) {
        work.allocations++
        return storage.apply(this, args)
      }
      // CPU fallback sends one request per lighting frame and crops its cached bitmap in 2D.
      const post = Worker.prototype.postMessage
      Worker.prototype.postMessage = function (data, ...rest: unknown[]) {
        if (data?.actors) work.maps++
        return Reflect.apply(post, this, [data, ...rest])
      }
      const image = CanvasRenderingContext2D.prototype.drawImage
      CanvasRenderingContext2D.prototype.drawImage = function (...args: unknown[]) {
        if (this.canvas.id === 'landscape-demo-canvas') work.presentations++
        return Reflect.apply(image, this, args)
      }
    }, mode)
    await page.goto('./iframe.html?viewMode=story&id=utilities-landscape--scroll-stress')
    const port = page.getByRole('region', { name: 'Scrolling relief' })
    const actors = port.locator('.neui-landscape')
    await expect(actors).toHaveCount(256)
    const work = () => page.evaluate(() =>
      (window as Window & { scrollWork: { maps: number; presentations: number; allocations: number } }).scrollWork)
    const scroll = async (top: number) => {
      const before = await work()
      await port.evaluate((el, y) => { el.scrollTop = y }, top)
      await expect.poll(async () => (await work()).presentations).toBeGreaterThan(before.presentations)
    }
    await expect.poll(async () => (await work()).presentations).toBeGreaterThan(0)
    await scroll(60)
    // The renderer may refine a large moving crowd once it settles.
    await page.waitForTimeout(250)
    const canvas = page.locator('#landscape-demo-canvas')
    const capture = async () => (await canvas.screenshot({ scale: 'css' })).toString('base64')
    const firstPixels = await capture()
    const warm = await work()
    for (const y of [64, 68, 72, 76, 80, 84, 88, 92, 96, 92, 88, 84]) await scroll(y)
    expect((await work()).maps).toBe(warm.maps)
    expect((await work()).allocations).toBe(warm.allocations)
    // Check that the *lit pixels* followed the DOM by 24 CSS pixels.
    const secondPixels = await capture()
    const { shifted, stationary } = await page.evaluate(async (frames) => {
      const [first, second] = await Promise.all(frames.map(async frame => {
        const image = await createImageBitmap(new Blob([Uint8Array.from(atob(frame), c => c.charCodeAt(0))], { type: 'image/png' }))
        const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')!
        ctx.drawImage(image, 0, 0)
        image.close()
        return ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height)
      }))
      let shifted = 0, stationary = 0
      for (let y = 12; y < second.height - 36; y += 2) {
        for (let x = 12; x < second.width - 24; x += 2) {
          const i = 4 * (y * second.width + x)
          stationary += Math.abs(second.data[i] - first.data[i])
          shifted += Math.abs(second.data[i] - first.data[i + 4 * 24 * second.width])
        }
      }
      return { shifted, stationary }
    }, [firstPixels, secondPixels])
    expect(stationary).toBeGreaterThan(0)
    expect(shifted).toBeLessThan(stationary * 0.1)
    await scroll(640)
    expect((await work()).maps).toBeGreaterThan(warm.maps)
    const exposed = await work()
    await actors.nth(96).evaluate(el => (el as HTMLElement).style.setProperty('--neui-light-strength', '4'))
    await expect.poll(async () => (await work()).maps).toBeGreaterThan(exposed.maps)
  })
}
