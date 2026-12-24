import { expect, test } from '@playwright/test'

test.use({
  launchOptions: async ({ launchOptions }, use) =>
    use({
      ...launchOptions,
      args: [
        '--enable-unsafe-webgpu',
        '--enable-features=Vulkan',
        '--use-vulkan=swiftshader',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
      ],
    }),
})
for (const renderer of ['WebGPU', 'WebGL 2', 'CPU']) {
  test(`four side widths, a square join and a signed arc profile on ${renderer}`, async ({ page }) => {
    if (renderer !== 'WebGPU')
      await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }))
    if (renderer === 'CPU')
      await page.addInitScript(() => {
        const get = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
          return args[0] === 'webgl2' ? null : Reflect.apply(get, this, args)
        } as typeof get
      })
    await page.setViewportSize({ width: 577, height: 860 })
    await page.goto('./iframe.html?id=utilities-landscape--merge&viewMode=story')
    const layer = page.locator('canvas[data-renderer]')
    await expect(layer).toHaveAttribute('data-renderer', renderer)
    const ring = page.locator('.ls-pane .ls-pair .ls').first()
    // Snapshot WebGPU in the submission turn, before the swap chain presents.
    if (renderer === 'WebGPU')
      await layer.evaluate((node) => {
        const canvas = node as HTMLCanvasElement
        const copy = document.createElement('canvas')
        const observer = new MutationObserver(() => {
          copy.width = canvas.width
          copy.height = canvas.height
          copy.getContext('2d')!.drawImage(canvas, 0, 0)
        })
        observer.observe(canvas, { attributes: true, attributeFilter: ['data-renderer'] })
        Reflect.set(canvas, 'submitted', copy)
      })
    await ring.evaluate((node) => {
      node.nextElementSibling?.remove()
      node.setAttribute(
        'style',
        'width:280px;height:112px;box-sizing:border-box;border:solid transparent;' +
          'border-width:4px 16px 8px 0;border-radius:0 48px 0 0;--ls-elevation:-6;--ls-edge:0%;' +
          '--ls-width:auto;--ls-shape:0;--ls-bevel:0px;--ls-lamp-1-power:0;--ls-lamp-2-power:0',
      )
    })
    const pixels = () =>
      layer.evaluate((node) => {
        const canvas = node as HTMLCanvasElement
        const copy = document.createElement('canvas')
        copy.width = canvas.width
        copy.height = canvas.height
        const ctx = copy.getContext('2d')!
        ctx.drawImage(Reflect.get(canvas, 'submitted') ?? canvas, 0, 0)
        const box = document.querySelector('.ls-pane .ls-pair .ls')!.getBoundingClientRect()
        const origin = canvas.getBoundingClientRect()
        function count(x: number, y: number, w: number, h: number) {
          const image = ctx.getImageData(box.left - origin.left + x, box.top - origin.top + y, w, h)
          return image.data.filter((v, i) => i % 4 === 3 && v > 8).length
        }
        return {
          sides: [count(80, -4, 1, 25), count(258, 80, 29, 1), count(80, 87, 1, 30), count(-8, 80, 30, 1)],
          arc: count(232, -2, 52, 50),
          join: count(277, 109, 3, 3),
        }
      })
    await expect
      .poll(async () => {
        const {
          sides: [top, right, bottom, left],
          join,
        } = await pixels()
        return left === 0 && top >= 3 && top <= 7 && bottom - top === 4 && right >= 15 && right <= 19 && join === 9
      })
      .toBe(true)
    const linear = await pixels()
    const shape = (value: string) =>
      ring.evaluate((el, value) => (el as HTMLElement).style.setProperty('--ls-shape', value), value)
    await shape('2')
    await expect.poll(async () => (await pixels()).arc).toBeGreaterThan(linear.arc * 1.15)
    await shape('-2')
    await expect.poll(async () => (await pixels()).arc).toBeLessThan(linear.arc * 0.85)
    expect((await pixels()).sides).toEqual(linear.sides)
  })
}

test('WebGPU retains a translated distance tile until its pixel alignment changes', async ({ page }) => {
  await page.setViewportSize({ width: 577, height: 860 })
  await page.goto('./iframe.html?id=utilities-landscape--merge&viewMode=story')
  const layer = page.locator('canvas[data-renderer]')
  await expect(layer).toHaveAttribute('data-renderer', 'WebGPU')
  const uploads = await layer.evaluate(async (canvas) => {
    const ring = document.querySelector<HTMLElement>('.ls-pane .ls-pair .ls')!
    ring.nextElementSibling?.remove()
    ring.style.cssText = 'width:120px;height:80px;border-radius:4px 20px;transition:none;--ls-width:4px;--ls-elevation:-2'
    const queue = Reflect.get(window, 'GPUQueue').prototype
    const write = queue.writeBuffer
    let count = 0
    queue.writeBuffer = function (buffer: { label: string }, ...args: unknown[]) {
      if (buffer.label === 'segments') count++
      return write.call(this, buffer, ...args)
    }
    const move = (offset: number) => new Promise<number>(resolve => {
      const observer = new MutationObserver(() => {
        observer.disconnect()
        resolve(count)
      })
      observer.observe(canvas, { attributes: true, attributeFilter: ['data-renderer'] })
      ring.style.translate = offset + 'px 0'
    })
    try {
      await move(0)
      count = 0
      return [await move(4), await move(12), await move(12.5), await move(13.5)]
    } finally {
      queue.writeBuffer = write
    }
  })
  expect(uploads).toEqual([0, 0, 1, 1])
})
