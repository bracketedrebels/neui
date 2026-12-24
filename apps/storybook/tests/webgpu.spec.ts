import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

test.use({
  viewport: { width: 577, height: 860 },
  launchOptions: async ({ launchOptions }, use) => use({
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

test('loads only WebGPU, renders the same relief as WebGL and recovers from device loss', async ({ page }) => {
  const requests = backends(page)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    const proto = Reflect.get(window, 'GPUAdapter').prototype
    const request = proto.requestDevice
    proto.requestDevice = async function (...args: unknown[]) {
      const device = await request.apply(this, args)
      device.addEventListener('uncapturederror', (event: { error: Error }) => { throw event.error })
      Reflect.set(window, 'currentDevice', device)
      return device
    }
  })
  await page.goto('./iframe.html?id=utilities-landscape--duet&viewMode=story')
  const layer = page.locator('canvas[data-renderer]')
  await expect(layer).toHaveAttribute('data-renderer', 'WebGPU', { timeout: 15000 })
  const original = await layer.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  await layer.evaluate(canvas => {
    canvas.removeAttribute('data-renderer')
    Reflect.get(window, 'currentDevice').destroy()
  })
  await expect(layer).toHaveAttribute('data-renderer', 'WebGPU')
  expect(await layer.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())).toBe(original)
  expect([...requests]).toEqual(['webgpu'])
  expect(errors).toEqual([])

  requests.clear()
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }))
  await page.reload()
  await expect(layer).toHaveAttribute('data-renderer', 'WebGL 2')
  expect([...requests]).toEqual(['gpu'])
  const diff = await layer.evaluate(async (canvas: HTMLCanvasElement, url) => {
    const image = new Image()
    image.src = url
    await image.decode()
    const copy = document.createElement('canvas')
    copy.width = canvas.width
    copy.height = canvas.height
    const ctx = copy.getContext('2d')!
    ctx.globalCompositeOperation = 'copy'
    function pixels(source: CanvasImageSource) {
      ctx.drawImage(source, 0, 0)
      return ctx.getImageData(0, 0, copy.width, copy.height).data
    }
    const a = pixels(image), b = pixels(canvas)
    let ink = 0, error = 0
    for (let i = 0; i < a.length; i += 4) {
      ink += a[i + 3]
      error += Math.abs(a[i + 3] - b[i + 3])
      for (let k = i; k < i + 3; k++) error += Math.abs(a[k] * a[i + 3] - b[k] * b[i + 3]) / 255
    }
    return { ink, mean: error / a.length }
  }, original)
  expect(diff.ink).toBeGreaterThan(100000)
  expect(diff.mean).toBeLessThan(0.5)
})

test('the WebGPU detail stays painted during scroll, lens movement and remount', async ({ page }) => {
  await page.goto('./iframe.html?id=utilities-landscape--duet&viewMode=story')
  const layer = page.locator('.ls-pane canvas')
  const lens = page.locator('.ls-lens canvas')
  await expect(layer).toHaveAttribute('data-renderer', 'WebGPU', { timeout: 15000 })
  await page.evaluate(() => { document.body.style.minHeight = '300vh' })
  const coverage = () => lens.evaluate((canvas: HTMLCanvasElement) => {
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    let alpha = 0
    for (let i = 3; i < data.length; i += 4) alpha += data[i]
    return alpha * 4 / data.length
  })
  await expect.poll(coverage).toBeGreaterThan(1)
  const initial = await coverage()
  for (const y of [15, 42, 0]) {
    await layer.evaluate((canvas, y) => new Promise<void>(resolve => {
      const observer = new MutationObserver(() => {
        observer.disconnect()
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      })
      observer.observe(canvas, { attributes: true, attributeFilter: ['data-renderer'] })
      window.scrollTo(0, y)
    }), y)
    expect(Math.abs(await coverage() - initial)).toBeLessThan(0.5)
  }
  const move = page.getByRole('button', { name: 'Move detail view' })
  await move.press('ArrowRight')
  await expect.poll(coverage).not.toBe(initial)
  await expect.poll(coverage).toBeGreaterThan(1)
  await move.press('ArrowLeft')
  await expect.poll(coverage).toBeCloseTo(initial, 1)
  await page.evaluate(() => window.scrollTo(0, innerHeight * 2))
  await expect(layer).not.toBeInViewport()
  await page.setViewportSize({ width: 390, height: 850 })
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect.poll(() => lens.evaluate((c: HTMLCanvasElement) => c.width === c.clientWidth)).toBe(true)
  await expect.poll(coverage).toBeGreaterThan(1)
})

for (const mode of ['no adapter', 'device rejected', 'software']) {
  test('selects one fallback for ' + mode, async ({ page }) => {
    const requests = backends(page)
    await page.addInitScript(mode => {
      Object.defineProperty(navigator, 'gpu', { value: {
        requestAdapter: async () => mode === 'no adapter' ? null : {
          requestDevice: async () => { throw Error('Device unavailable') },
        },
      } })
      if (mode === 'software') {
        const get = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof get>) {
          return args[0] === 'webgl2' ? null : Reflect.apply(get, this, args)
        } as typeof get
      }
    }, mode)
    await page.goto('./iframe.html?id=utilities-landscape--merge&viewMode=story')
    const software = mode === 'software'
    await expect(page.locator('canvas[data-renderer]')).toHaveAttribute('data-renderer', software ? 'CPU' : 'WebGL 2')
    expect([...requests]).toEqual([software ? 'paint' : 'gpu'])
  })
}

function backends(page: Page) {
  const requests = new Set<string>()
  page.on('request', request => {
    const match = new URL(request.url()).pathname.match(/\/assets\/(webgpu|gpu|paint)-[^/]+\.js$/)
    if (match) requests.add(match[1])
  })
  return requests
}
