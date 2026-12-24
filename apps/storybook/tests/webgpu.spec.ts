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

test('motion benchmark replays both lamp orbits and optional deformation on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./iframe.html?id=utilities-landscape--motion-benchmark&viewMode=story')
  const board = page.locator('.ls-bench')
  const elements = board.getByLabel('Elements')
  await expect(elements.locator('option')).toHaveText(['32', '64', '128', '256', '512', '1024'])
  await expect(board.locator('header span')).toHaveText('WebGPU', { timeout: 15000 })
  const paths = board.locator('path.ls')
  await expect(paths).toHaveCount(32)
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
  const pose = () => paths.first().evaluate(p => {
    const read = (key: string) => getComputedStyle(p).getPropertyValue('--ls-' + key)
    return {
      transform: p.getAttribute('transform'), z: read('elevation'),
      first: read('lamp-1-at'), second: read('lamp-2-at'),
      lengths: [read('lamp-1-len'), read('lamp-2-len')].map(parseFloat),
    }
  })
  const start = await pose()
  expect(start.lengths[0]).toBeGreaterThanOrEqual(20)
  expect(start.lengths[1]).toBeLessThanOrEqual(70)
  expect(start.lengths[0]).toBeLessThan(start.lengths[1])
  const replay = board.getByRole('button', { name: 'Replay seed' })
  await replay.click()
  await expect.poll(async () => (await pose()).z).not.toBe(start.z)
  const moved = await pose()
  expect(moved.transform).not.toBe(start.transform)
  expect(moved.first).not.toBe(start.first)
  expect(moved.second).not.toBe(start.second)
  await expect(board.locator('.ls-meter strong').nth(1)).toHaveText(/\d+\.\d/, { timeout: 10000 })
  await board.getByRole('button', { name: 'Stop' }).click()
  await board.getByLabel('Renderer').selectOption('WebGL 2')
  await expect(board.locator('header span')).toHaveText('WebGL 2', { timeout: 15000 })
  expect(await pose()).toEqual(start)
  await elements.selectOption('64')
  await board.getByLabel('Preset').selectOption('Star')
  await board.getByLabel('Elevation').uncheck()
  await board.getByLabel('Shape').uncheck()
  await expect(paths).toHaveCount(64)
  await expect(board.getByRole('status')).toHaveText('Ready')
  const fixed = await pose()
  await replay.click()
  await expect.poll(async () => (await pose()).first).not.toBe(fixed.first)
  expect((await pose()).z).toBe(fixed.z)
  await board.getByRole('button', { name: 'Stop' }).click()
})

test('isolates each motion channel and counts frames that reuse the field', async ({ page }) => {
  test.setTimeout(60000)
  await page.goto('./iframe.html?id=utilities-landscape--motion-benchmark&viewMode=story')
  const board = page.locator('.ls-bench')
  const state = () => board.locator('path.ls').first().evaluate(path => {
    const css = getComputedStyle(path)
    const transform = path.getAttribute('transform')!
    return {
      Travel: transform.split(' scale')[0],
      Shape: transform.split(' scale')[1],
      Elevation: css.getPropertyValue('--ls-elevation'),
      Orbit: css.getPropertyValue('--ls-lamp-1-at'),
      Power: css.getPropertyValue('--ls-lamp-1-power'),
    }
  })
  await expect(board.getByRole('status')).toHaveText('Ready', { timeout: 15000 })
  const baseline = await state()
  const replay = board.getByRole('button', { name: 'Replay seed' })
  for (const channel of ['Static', 'Power', 'Orbit', 'Elevation', 'Shape', 'Travel'] as const) {
    const off = board.getByRole('button', { name: 'All off' })
    if (await off.count()) await off.click()
    if (channel !== 'Static') await board.getByLabel(channel, { exact: true }).check()
    await expect(replay).toBeEnabled()
    await expect.poll(state).toEqual(baseline)
    await replay.click()
    const reuse = ['Static', 'Power', 'Orbit'].includes(channel)
    await expect(board.locator('.ls-diagnostics b').first()).toHaveText(reuse ? '100%' : '0%', { timeout: 10000 })
    await expect.poll(async () => Number(await board.locator('.ls-meter strong').nth(1).textContent())).toBeGreaterThan(0)
    const updated = await state()
    const changed = (Object.keys(updated) as (keyof typeof updated)[]).filter(key => updated[key] !== baseline[key])
    expect(changed).toEqual(channel === 'Static' ? [] : [channel])
    await board.getByRole('button', { name: 'Stop' }).click()
  }
})
