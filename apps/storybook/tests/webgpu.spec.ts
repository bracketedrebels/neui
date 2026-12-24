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
