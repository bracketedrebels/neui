import { expect, test } from '@playwright/test'

// Exercise the existing fallback-specific pixel and context restoration tests on every host.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }))
})

test('Landscape article mounts local scenes, moves the lens and exposes live CSS', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('./?path=/docs/utilities-landscape--docs')
  const cards = page.locator('.ls-lesson')
  await expect(cards).toHaveCount(12)
  await expect(page.locator('[data-example="gap-motion"]')).toHaveCount(0)
  const ink = cards.first()
  await expect(ink.locator('[data-renderer]')).toBeAttached({ timeout: 15000 })
  await expect(ink.getByLabel('Active renderer')).toHaveText('WebGL 2')
  await expect(page.getByRole('heading', { name: 'Offline use in a PWA' })).toBeAttached()
  const word = ink.locator('.ls')
  await expect(word).toHaveText('landscape')
  await expect(ink.locator('input, select, button, .ls-lens')).toHaveCount(0)
  await expect(ink.locator('.ls-stage')).toHaveCSS('--ls-sun-angle', '319deg')
  await expect(word).toHaveCSS('--ls-lamp-1-r', '118px')
  await expect(word).toHaveCSS('--ls-lamp-2-color', 'rgb(0, 10, 1)')
  for (const n of [1, 2]) {
    await expect(word).toHaveCSS(`--ls-lamp-${n}-at`, '0%')
    await expect(word).toHaveCSS(`--ls-lamp-${n}-len`, '100%')
  }
  await expect(ink.getByLabel('Preparing relief')).toBeHidden()
  await ink.locator('summary').click()
  await expect(ink.locator('pre')).toContainText('ls-lamp-2-span-full')
  await ink.locator('summary').click()
  const demo = cards.nth(1)
  await demo.scrollIntoViewIfNeeded()
  await expect(demo.locator('[data-renderer]')).toBeAttached()
  const crop = demo.locator('.ls-crop')
  const start = await crop.getAttribute('style')
  await demo.getByRole('button', { name: 'Move detail view' }).press('ArrowRight')
  await expect(crop).not.toHaveAttribute('style', start!)
  await demo.locator('summary').click()
  await demo.getByLabel('Control group').selectOption('Lamp 2')
  await demo.getByLabel('--ls-lamp-2-power', { exact: true }).press('End')
  await demo.getByLabel('Control group').selectOption('Scene')
  await demo.getByLabel('--ls-sun-angle', { exact: true }).press('Home')
  await expect(demo.locator('pre')).toContainText('--ls-lamp-2-power: 4')
  await expect(demo.locator('pre')).toContainText('--ls-sun-angle: 0deg')
  await demo.getByText('Reset').click()
  await expect(demo.locator('pre')).not.toContainText('--ls-lamp-2-power')

  const gaps = page.locator('[data-example="gaps"]')
  await gaps.scrollIntoViewIfNeeded()
  await expect(gaps.locator('[data-renderer]')).toBeAttached()
  await gaps.getByLabel('--ls-end-scope', { exact: true }).selectOption('path')
  await expect(gaps.locator('pre')).toContainText('--ls-end-scope: path')
  await page.setViewportSize({ width: 390, height: 850 })
  const offset = page.locator('[data-example="offset"]')
  await offset.scrollIntoViewIfNeeded()
  await expect(offset.locator('[data-renderer]')).toBeAttached()
  const zoom = offset.locator('.ls-lens canvas')
  const pixels = () => zoom.evaluate((c) => (c as HTMLCanvasElement).toDataURL())
  const before = await pixels()
  await offset.getByLabel('--ls-lamp-1-offset', { exact: true }).press('Home')
  await expect(offset.locator('pre')).toContainText('--ls-lamp-1-offset: -14px')
  await expect.poll(pixels).not.toBe(before)
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
  expect(errors).toEqual([])
})

test('the initial and reset crop follow the start of the curve across breakpoints', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-landscape--ends&viewMode=story')
  const crop = page.locator('.ls-crop')
  const coversTip = () => crop.evaluate(box => {
    const path = box.parentElement!.querySelector('path')!
    const point = path.getPointAtLength(20).matrixTransform(path.getScreenCTM()!)
    const rect = box.getBoundingClientRect()
    return point.x > rect.left && point.x < rect.right && point.y > rect.top && point.y < rect.bottom
  })
  for (const width of [1280, 390, 577]) {
    await page.setViewportSize({ width, height: 850 })
    await expect.poll(coversTip).toBe(true)
  }
  await page.getByRole('button', { name: 'Move detail view' }).click()
  await expect.poll(coversTip).toBe(false)
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect.poll(coversTip).toBe(true)
})

test('reflection and grain controls change the rendered detail', async ({ page }) => {
  for (const [scene, keys] of [
    ['reflection', ['lift', 'spec']],
    ['sun', ['amp']],
  ] as const) {
    await page.goto('./iframe.html?id=utilities-landscape--' + scene + '&viewMode=story')
    const layer = page.locator('canvas[data-renderer]')
    await expect(layer).toHaveAttribute('data-renderer', 'WebGL 2')
    const pixels = () => page.locator('.ls-lens canvas').evaluate((c) => (c as HTMLCanvasElement).toDataURL())
    for (const key of keys) {
      const control = page.getByLabel('--ls-' + key, { exact: true })
      const before = await pixels()
      await control.press('End')
      await expect.poll(async () => (await pixels()) !== before).toBe(true)
      if (key === 'lift') {
        expect(
          await page.locator('.ls-pane .ls-stage').evaluate((el) => getComputedStyle(el).getPropertyValue('--ls-lift')),
        ).toBe('24px')
      }
    }
  }
})

test('offset filaments end at the walls without wrapping around either cap', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-landscape--duet&viewMode=story')
  const layer = page.locator('canvas[data-renderer]')
  await expect(layer).toHaveAttribute('data-renderer', 'WebGL 2')
  await page.locator('.ls-pane .ls-stage').evaluate((stage) => {
    for (const key of ['sun', 'direct', 'bounce']) (stage as HTMLElement).style.setProperty('--ls-' + key, '0')
    stage.querySelector('path')!.setAttribute('d', 'M80 90 H320')
  })
  // Only the two filaments remain. A radial cap would extend each by 5px.
  await expect
    .poll(() =>
      layer.evaluate((node) => {
        const canvas = node as HTMLCanvasElement
        const read = () => {
          const copy = document.createElement('canvas')
          copy.width = canvas.width
          copy.height = canvas.height
          const surface = copy.getContext('2d')!
          surface.drawImage(canvas, 0, 0)
          return surface
        }
        const path = document.querySelector<SVGPathElement>('.ls-pane path')!
        const box = canvas.getBoundingClientRect()
        const { width, height } = canvas
        const pixels = read().getImageData(0, 0, width, height).data
        let first = Infinity,
          last = -Infinity
        for (let i = 3; i < pixels.length; i += 4) {
          if (pixels[i] < 60) continue
          const x = box.left + ((((i >> 2) % width) + 0.5) * box.width) / width
          first = Math.min(first, x)
          last = Math.max(last, x)
        }
        const bounds = path.getBoundingClientRect()
        return Math.max(Math.abs(first - bounds.left), Math.abs(last - bounds.right))
      }),
    )
    .toBeLessThan(2)
})

test('equal height rings share the same plateau in either draw order', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 860 })
  await page.goto('./iframe.html?id=utilities-landscape--merge&viewMode=story')
  const layer = page.locator('canvas[data-renderer]')
  await expect(layer).toHaveAttribute('data-renderer', 'WebGL 2')
  const result = await layer.evaluate(async (node) => {
    const canvas = node as HTMLCanvasElement
    const read = () => {
      const copy = document.createElement('canvas')
      copy.width = canvas.width
      copy.height = canvas.height
      const surface = copy.getContext('2d')!
      surface.drawImage(canvas, 0, 0)
      return surface
    }
    const pair = document.querySelector<HTMLElement>('.ls-pane .ls-pair')!
    const capture = (direction: string) =>
      new Promise<Uint8ClampedArray>((resolve) => {
        const observer = new MutationObserver(() => {
          observer.disconnect()
          resolve(read().getImageData(0, 0, canvas.width, canvas.height).data)
        })
        observer.observe(canvas, { attributes: true, attributeFilter: ['data-renderer'] })
        pair.style.flexDirection = direction
      })
    pair.style.setProperty('--distance', '3px')
    pair.closest<HTMLElement>('.ls-stage')!.style.setProperty('--ls-sag', '11')
    for (const el of pair.querySelectorAll<HTMLElement>('.ls')) {
      el.style.setProperty('--ls-width', '18px')
      el.style.setProperty('--ls-elevation', '6.5')
    }
    const before = await capture('row')
    const left = pair.children[0].getBoundingClientRect().left
    const after = await capture('row-reverse')
    return {
      moved: pair.children[0].getBoundingClientRect().left > left,
      visible: before.some((v) => v > 0),
      changes: before.reduce((n, v, i) => n + Number(Math.abs(v - after[i]) > 1), 0),
    }
  })
  expect(result).toEqual({ moved: true, visible: true, changes: 0 })
})

test('offset filaments skip empty atlas blocks and preserve subpixel coverage at high power', async ({ page }) => {
  await page.setViewportSize({ width: 577, height: 860 })
  await page.goto('./iframe.html?id=utilities-landscape--offset&viewMode=story')
  const layer = page.locator('canvas[data-renderer]')
  await expect(layer).toHaveAttribute('data-renderer', 'WebGL 2')
  const result = await layer.evaluate(async (node) => {
    const canvas = node as HTMLCanvasElement
    const read = () => {
      const copy = document.createElement('canvas')
      copy.width = canvas.width
      copy.height = canvas.height
      const surface = copy.getContext('2d')!
      surface.drawImage(canvas, 0, 0)
      return surface
    }
    const stage = document.querySelector<HTMLElement>('.ls-pane .ls-stage')!
    const path = stage.querySelector('path')!
    const { width, height } = canvas
    const redraw = (change: () => void) =>
      new Promise<void>((resolve) => {
        const observer = new MutationObserver(() => {
          observer.disconnect()
          resolve()
        })
        observer.observe(node, { attributes: true, attributeFilter: ['data-renderer'] })
        change()
      })
    await redraw(() => {
      for (const key of ['sun', 'direct', 'bounce']) stage.style.setProperty('--ls-' + key, '0')
      path.style.setProperty('--ls-lamp-1-offset', '-8.5px')
    })
    const pixels = read().getImageData(0, 0, width, height).data
    // Isolate the filament. Even its brightest pixels must lie inside the stroke.
    const mask = document.createElement('canvas')
    mask.width = width
    mask.height = height
    const brush = mask.getContext('2d')!
    const rect = canvas.getBoundingClientRect()
    const m = path.getScreenCTM()!
    brush.setTransform(m.a, m.b, m.c, m.d, m.e - rect.left, m.f - rect.top)
    brush.lineWidth = 18 / m.a
    brush.lineCap = 'round'
    brush.stroke(new Path2D(path.getAttribute('d')!))
    const strip = brush.getImageData(0, 0, width, height).data
    let stray = 0,
      lit = 0
    for (let i = 3; i < pixels.length; i += 4)
      if (pixels[i] > 30) {
        lit++
        if (!strip[i]) stray++
      }
    const y = Math.floor(height / 2)
    const py = (rect.top + y - m.f) / m.d
    await redraw(() => {
      path.style.setProperty('--ls-lamp-1-w', '1px')
      path.style.setProperty('--ls-lamp-1-power', '4')
      path.setAttribute('d', `M60 ${py} H340`)
    })
    const column = read().getImageData(Math.floor(width / 2), y - 1, 1, 2).data
    // A diagonal crosses the pixel grid at different phases. Its integrated
    // brightness per column should stay constant even at full power.
    await redraw(() => {
      path.style.setProperty('--ls-lamp-1-w', '1.5px')
      path.setAttribute('d', 'M65 45 L335 135')
    })
    const diagonal = read().getImageData(Math.floor(width / 2) - 30, 0, 60, height).data
    const sums = Array.from({ length: 60 }, (_, x) => {
      let sum = 0
      for (let row = 0; row < height; row++) sum += diagonal[4 * (row * 60 + x) + 3]
      return sum / 255
    })
    return { stray, lit, alpha: [column[3], column[7]], sums }
  })
  const expected = 1.5 * Math.hypot(1, 1 / 3)
  for (const sum of result.sums) expect(Math.abs(sum - expected)).toBeLessThan(0.04)
  expect(result.lit).toBeGreaterThan(200)
  expect(result.stray).toBe(0)
  for (const a of result.alpha) {
    expect(a).toBeGreaterThan(120)
    expect(a).toBeLessThan(136)
  }
})

test('dragging unlit rings skips distance uploads and a lamp reuses the same segment coefficients', async ({
  page,
}) => {
  await page.addInitScript(trackLandscapeUploads)
  await page.goto('./iframe.html?id=utilities-landscape--merge&viewMode=story')
  const layer = page.locator('canvas[data-renderer]')
  await expect(layer).toHaveAttribute('data-renderer', 'WebGL 2')
  const result = await layer.evaluate(async (node) => {
    const pair = document.querySelector<HTMLElement>('.ls-pane .ls-pair')!
    const ring = pair.querySelectorAll<HTMLElement>('.ls')[1]
    const draw = (change: () => void) =>
      new Promise<string>((resolve) => {
        const observer = new MutationObserver(() => {
          observer.disconnect()
          resolve((node as HTMLCanvasElement).toDataURL())
        })
        observer.observe(node, { attributes: true, attributeFilter: ['data-renderer'] })
        change()
      })
    const tiles = () => Number(document.documentElement.dataset.tiles || 0)
    const start = (node as HTMLCanvasElement).toDataURL()
    const moved = await draw(() => pair.style.setProperty('--distance', '3px'))
    const unlit = tiles()
    const lit = await draw(() => {
      ring.style.setProperty('--ls-lamp-1-power', '3')
      ring.style.setProperty('--ls-lamp-1-len', '20%')
      ring.style.setProperty('--ls-lamp-1-at', '95%')
    })
    const shifted = await draw(() => ring.style.setProperty('--ls-lamp-1-at', '40%'))
    const restored = await draw(() => ring.style.setProperty('--ls-lamp-1-power', '0'))
    return {
      samples: !!document.documentElement.dataset.samples,
      shifted: shifted !== lit,
      raster: !!document.documentElement.dataset.raster,
      unlit,
      total: tiles(),
      moved: start !== moved,
      lamp: lit !== moved,
      restored: restored === moved,
    }
  })
  expect(result).toEqual({
    samples: false,
    shifted: true,
    raster: false,
    unlit: 0,
    total: 1,
    moved: true,
    lamp: true,
    restored: true,
  })
})

test('presents directly, restores a lost context and survives scrolling away and back', async ({ page }) => {
  await page.goto('./?path=/docs/utilities-landscape--docs')
  const scene = page.locator('[data-example="merge"]')
  await scene.scrollIntoViewIfNeeded()
  const layer = scene.locator('canvas[data-renderer]')
  await expect(layer).toHaveAttribute('data-renderer', 'WebGL 2')
  const image = () => layer.evaluate((node) => (node as HTMLCanvasElement).toDataURL())
  const initial = await image()
  await layer.evaluate(async (node) => {
    const gl = (node as HTMLCanvasElement).getContext('webgl2')!
    const extension = gl.getExtension('WEBGL_lose_context')!
    const lost = new Promise<void>((resolve) =>
      node.addEventListener('webglcontextlost', () => resolve(), { once: true }),
    )
    extension.loseContext()
    await lost
    const restored = new Promise<void>((resolve) =>
      node.addEventListener('webglcontextrestored', () => resolve(), { once: true }),
    )
    // Wait until the browser has processed preventDefault on the loss event.
    requestAnimationFrame(() => extension.restoreContext())
    await restored
  })
  await expect.poll(image).toBe(initial)
  await page.locator('[data-example="ink"]').scrollIntoViewIfNeeded()
  await expect.poll(async () => (await image()) !== initial).toBe(true)
  await scene.scrollIntoViewIfNeeded()
  await expect.poll(image).toBe(initial)
})

test('keeps a pre-existing 2D context usable when a scene mounts', async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      if (args[0] === 'webgl2' && this.closest('.ls-pane')) Reflect.apply(get, this, ['2d'])
      return Reflect.apply(get, this, args)
    } as typeof get
  })
  await page.goto('./iframe.html?id=utilities-landscape--merge&viewMode=story')
  const layer = page.locator('canvas[data-renderer]')
  await expect(layer).toHaveAttribute('data-renderer', 'WebGL 2')
  await expect
    .poll(() =>
      layer.evaluate((node) => {
        const c = node as HTMLCanvasElement
        return c
          .getContext('2d')!
          .getImageData(0, 0, c.width, c.height)
          .data.some((value) => value > 0)
      }),
    )
    .toBe(true)
})

test('retains the software renderer when WebGL 2 is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      return args[0] === 'webgl2' ? null : Reflect.apply(get, this, args)
    } as typeof get
  })
  await page.goto('./iframe.html?id=utilities-landscape--merge&viewMode=story')
  const layer = page.locator('canvas[data-renderer]')
  await expect(layer).toHaveAttribute('data-renderer', 'CPU')
  const image = () => layer.evaluate((node) => (node as HTMLCanvasElement).toDataURL())
  const initial = await image()
  await page.getByLabel('--distance', { exact: true }).press('End')
  await expect.poll(async () => (await image()) !== initial).toBe(true)
})
for (const renderer of ['WebGL 2', 'CPU']) {
  test(`overlapping grooves have one floor and two outer walls on ${renderer}`, async ({ page }) => {
    if (renderer === 'CPU') {
      await page.addInitScript(() => {
        const get = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
          return args[0] === 'webgl2' ? null : Reflect.apply(get, this, args)
        } as typeof get
      })
    }
    await page.setViewportSize({ width: 577, height: 860 })
    await page.goto('./iframe.html?id=utilities-landscape--merge&viewMode=story')
    const layer = page.locator('canvas[data-renderer]')
    await expect(layer).toHaveAttribute('data-renderer', renderer)
    const result = await layer.evaluate(async (node) => {
      const canvas = node as HTMLCanvasElement
      const pair = document.querySelector<HTMLElement>('.ls-pane .ls-pair')!
      const rings = pair.querySelectorAll<HTMLElement>('.ls')
      const copy = document.createElement('canvas')
      copy.width = canvas.width
      copy.height = canvas.height
      const ctx = copy.getContext('2d')!
      const sample = (change: () => void) =>
        new Promise<number[]>((resolve) => {
          const observer = new MutationObserver(() => {
            observer.disconnect()
            ctx.globalCompositeOperation = 'copy'
            ctx.drawImage(canvas, 0, 0)
            const line = ctx.getImageData(Math.floor(canvas.width / 2) - 22, Math.floor(canvas.height / 2), 45, 1).data
            resolve(Array.from(line.filter((_, i) => i % 4 === 3)))
          })
          observer.observe(canvas, { attributes: true, attributeFilter: ['data-renderer'] })
          change()
        })
      const stage = pair.closest<HTMLElement>('.ls-stage')!
      stage.style.setProperty('--ls-amp', '0')
      pair.style.setProperty('--distance', '6px')
      for (const ring of rings) {
        ring.style.setProperty('--ls-width', '28px')
        ring.style.setProperty('--ls-bevel', '2px')
        ring.style.setProperty('--ls-edge', '100%')
      }
      const levels = []
      for (const depth of [0.5, 1, 2, 4, 6, 8, 10]) {
        const row = await sample(() =>
          rings.forEach((ring) => ring.style.setProperty('--ls-elevation', String(-depth))),
        )
        levels.push(row[22])
      }
      const row = await sample(() => (pair.style.flexDirection = 'row-reverse'))
      const flipped = await sample(() => (pair.style.flexDirection = 'row'))
      const left = await sample(() => rings[1].style.setProperty('--ls-enabled', 'off'))
      const right = await sample(() => {
        rings[1].style.removeProperty('--ls-enabled')
        rings[0].style.setProperty('--ls-enabled', 'off')
      })
      const dark = await sample(() => {
        rings[0].style.removeProperty('--ls-enabled')
        stage.style.setProperty('--ls-sun', '0')
      })
      return { levels, row, flipped, dark, left, right }
    })
    for (let i = 1; i < result.levels.length; i++) expect(result.levels[i]).toBeGreaterThan(result.levels[i - 1])
    expect(result.row).toEqual(result.flipped)
    // Compare with the uninterrupted floor at exactly the same distance from
    // the outer wall. Adding the other ring must leave no trace of its hidden lip.
    expect(result.row.slice(0, 22)).toEqual(result.left.slice(0, 22))
    expect(result.row.slice(23)).toEqual(result.right.slice(23))
    expect(Math.max(...result.row.slice(3, 8))).toBeGreaterThan(result.row[22])
    expect(Math.max(...result.row.slice(-8, -3))).toBeGreaterThan(result.row[22])
    expect(Math.max(...result.dark)).toBe(0)
  })
}

test('the Gap guide mounts the extension example separately from Landscape', async ({ page }) => {
  await page.goto('./?path=/docs/utilities-gap--docs')
  const demo = page.locator('[data-example="gap-motion"]')
  await expect(demo).toBeVisible()
  await expect(demo.locator('canvas[data-renderer]')).toBeAttached({ timeout: 15000 })
  await expect(page).toHaveTitle('Gap · Cut gaps in SVG relief paths · NEUI')
})

test('moving a gap preserves arc length and animates separate paths', async ({ page }) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 390, height: 840 })
  await page.goto('./iframe.html?id=utilities-landscape--gap-motion&viewMode=story')
  const demo = page.locator('[data-example="gap-motion"]')
  const paths = demo.locator('path')
  await expect(demo.locator('canvas[data-renderer]')).toBeAttached()
  const mode = demo.getByLabel('Geometry')
  await mode.selectOption('Rewrite SVG')
  const size = () => paths.first().evaluate((el) => (el as SVGPathElement).getTotalLength())
  const length = demo.getByLabel('Gap length', { exact: true })
  const start = demo.getByLabel('Gap start', { exact: true })
  await length.press('Home')
  const whole = await size()
  expect(whole).toBeGreaterThan(350)
  await expect(paths).toHaveAttribute('d', /^M[^M]+$/)
  await length.press('End')
  await expect(paths).toHaveAttribute('d', /^M[^M]+$/)
  expect((await size()) / whole).toBeCloseTo(0.38, 2)
  await start.press('Home')
  await expect(paths).toHaveAttribute('d', '')
  await demo.getByText('Reset').click()
  await mode.selectOption('Rewrite SVG')
  await expect(paths).toHaveAttribute('d', /^M[^M]+M[^M]+$/)
  expect((await size()) / whole).toBeCloseTo(0.76, 2)
  await mode.selectOption('Interval')
  for (const count of [32, 64]) {
    await demo.getByLabel('Curves').selectOption(String(count))
    await expect(paths).toHaveCount(count)
    const original = await paths.first().getAttribute('d')
    const snapshot = () =>
      paths.evaluateAll((nodes) => nodes.map((p) => (p as SVGPathElement).style.getPropertyValue('--ls-gap-len')))
    const initial = await snapshot()
    await demo.getByRole('button', { name: /Run/ }).click()
    await expect.poll(async () => new Set(await snapshot()).size).toBeGreaterThan(count * 0.9)
    await expect.poll(async () => (await snapshot()).some((d) => d === '0%')).toBe(true)
    expect(await paths.first().getAttribute('d')).toBe(original)
    await expect(demo.locator('.ls-rate')).toContainText('Landscape', { timeout: 15000 })
    await expect(demo.getByRole('button', { name: /Run/ })).toBeVisible({ timeout: 15000 })
    await expect.poll(snapshot).toEqual(initial)
  }
})

test('three cuts hide a point lamp without shifting its original position', async ({ page }) => {
  await page.addInitScript(trackLandscapeUploads)
  await page.goto('./iframe.html?id=utilities-landscape--gap-motion&viewMode=story')
  const demo = page.locator('[data-example="gap-motion"]')
  const layer = demo.locator('canvas')
  await expect(layer).toHaveAttribute('data-renderer', 'WebGL 2')
  await demo.getByLabel('Geometry').selectOption('Three gaps')
  const path = demo.locator('path')
  await expect(path).toHaveCSS('--ls-gap-2-at', '40%')
  await expect(path).toHaveCSS('--ls-gap-3-len', '10%')
  await path.evaluate((node) => {
    const p = node as SVGPathElement
    p.setAttribute('d', 'M20 90 H380')
    p.closest<HTMLElement>('.ls-stage')!.style.setProperty('--ls-sun', '0')
    p.style.setProperty('--ls-end', '0px')
    p.style.setProperty('--ls-lamp-1-at', '45%')
    p.style.setProperty('--ls-lamp-1-len', '0%')
  })
  const center = () =>
    layer.evaluate((node) => {
      const canvas = node as HTMLCanvasElement
      const copy = document.createElement('canvas')
      copy.width = canvas.width
      copy.height = canvas.height
      const ctx = copy.getContext('2d')!
      ctx.drawImage(canvas, 0, 0)
      const data = ctx.getImageData(0, 0, copy.width, copy.height).data
      let sum = 0,
        weighted = 0
      for (let i = 3; i < data.length; i += 4) {
        sum += data[i]
        weighted += data[i] * ((i >> 2) % copy.width)
      }
      return sum ? weighted / sum / copy.width : -1
    })
  await expect.poll(center).toBe(-1)
  const uploads = () => page.locator('html').getAttribute('data-tiles')
  const before = await uploads()
  expect(Number(before)).toBeGreaterThan(0)
  await path.evaluate((node) => (node as SVGPathElement).style.setProperty('--ls-gap-2-at', '55%'))
  await expect.poll(center).toBeCloseTo(0.455, 2)
  expect(await uploads()).toBe(before)
})

function trackLandscapeUploads() {
  const proto = WebGL2RenderingContext.prototype
  const buffer = proto.bufferData
  proto.bufferData = function (this: WebGL2RenderingContext, ...args: unknown[]) {
    if (args[1] instanceof Float32Array) document.documentElement.dataset.samples = 'true'
    Reflect.apply(buffer, this, args)
  }
  for (const key of ['texImage2D', 'texSubImage2D'] as const) {
    const upload = proto[key]
    proto[key] = function (this: WebGL2RenderingContext, ...args: unknown[]) {
      if (args[8] instanceof Float32Array) {
        const unit = this.getParameter(this.ACTIVE_TEXTURE)
        const root = document.documentElement
        if (unit === this.TEXTURE1) root.dataset.raster = 'true'
        if (unit === this.TEXTURE9) root.dataset.tiles = String(Number(root.dataset.tiles || 0) + 1)
      }
      Reflect.apply(upload, this, args)
    }
  }
}

test('SVG transforms and path edits render without native point sampling', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-landscape--duet&viewMode=story')
  const layer = page.locator('.ls-pane canvas')
  await expect(layer).toHaveAttribute('data-renderer', 'WebGL 2')
  const result = await layer.evaluate(async (canvas: HTMLCanvasElement) => {
    const path = document.querySelector<SVGPathElement>('.ls-pane path')!
    const sample = SVGGeometryElement.prototype.getPointAtLength
    let calls = 0
    SVGGeometryElement.prototype.getPointAtLength = function (distance) {
      calls++
      return sample.call(this, distance)
    }
    const draw = (change: () => void) => new Promise<string>(resolve => {
      const observer = new MutationObserver(() => {
        observer.disconnect()
        resolve(canvas.toDataURL())
      })
      observer.observe(canvas, { attributes: true, attributeFilter: ['data-renderer'] })
      change()
    })
    try {
      const original = await draw(() => path.setAttribute('d', 'M40 100 Q180 10 330 110'))
      const initial = calls
      const moved = await draw(() => path.setAttribute('transform', 'translate(13.137 4.875)'))
      const scaled = await draw(() => path.setAttribute('transform', 'scale(0.82 1.14)'))
      const restored = await draw(() => path.removeAttribute('transform'))
      const transformed = calls
      const edited = await draw(() => path.setAttribute('d', 'M40 100 Q180 170 330 110'))
      const attribute = calls
      const styled = await draw(() => path.style.setProperty('d', 'path("M40 100 Q180 10 330 110")'))
      const css = calls
      await draw(() => path.style.setProperty('d', 'path("M40 100 Q180 10 330 110 M10 10 L80 10")'))
      const appended = calls - css
      await draw(() => path.style.setProperty('d', 'path("M40 100 Q180 10 330 110 M10 10 L120 10")'))
      return {
        initial, transformed, attribute, css, appended, stretched: calls - css - appended,
        moved: moved !== original, scaled: scaled !== moved, restored: restored === original,
        edited: edited !== original, styled: styled === original,
      }
    } finally {
      SVGGeometryElement.prototype.getPointAtLength = sample
    }
  })
  expect(result).toMatchObject({ initial: 0, transformed: 0, attribute: 0, css: 0, appended: 0, stretched: 0 })
  expect(result).toMatchObject({ moved: true, scaled: true, restored: true, edited: true, styled: true })
})

test('a raised ring releases its centre when the gap opens and recovers when closed', async ({ page }) => {
  await page.goto('./?path=/docs/utilities-gap--docs')
  const demo = page.getByRole('region', { name: 'Ring tension' })
  await demo.scrollIntoViewIfNeeded()
  const height = demo.getByLabel('Centre height')
  const gap = demo.getByRole('slider', { name: 'Opening' })
  await expect(height).toHaveText('8.00 px', { timeout: 15000 })
  const offset = await demo.locator('.ls-stage path').evaluate((p) => {
    const stage = p.closest('.ls-stage')!.getBoundingClientRect()
    const circle = p.getBoundingClientRect()
    return Math.abs(circle.top + circle.height / 2 - stage.top - stage.height / 2)
  })
  expect(offset).toBeLessThan(1)
  await gap.fill('50')
  await expect(height).toHaveText(/^[45]\.\d+ px$/)
  await gap.fill('100')
  await expect(height).toHaveText('0.00 px')
  await gap.fill('0')
  await expect(height).toHaveText('8.00 px')
})
