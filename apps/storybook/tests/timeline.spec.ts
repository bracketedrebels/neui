import { expect, test } from '@playwright/test'

const url = './iframe.html?id=utilities-kit--form&viewMode=story'
test.use({ viewport: { width: 390, height: 844 } })

test('the last submitted canvas follows the document while the next animation callback is held', async ({ page }) => {
  await page.goto(url)
  const canvas = page.locator('canvas.digest-material')
  await expect.poll(() => canvas.evaluate((el) => el.getAnimations().length)).toBe(1)
  await page.evaluate(() => document.fonts.ready)
  const offsets = await canvas.evaluate(async (el) => {
    const field = document.querySelector('#priority')!
    const raf = window.requestAnimationFrame
    const next = () => new Promise((resolve) => raf.call(window, resolve))
    await next()
    await next()
    // Freeze the timeline independently from document scroll, as during a
    // browser toolbar transition. Native movement should still carry the bitmap.
    const animation = el.getAnimations()[0]
    animation.pause()
    await animation.ready
    const first = field.getBoundingClientRect().top
    const held: FrameRequestCallback[] = []
    window.requestAnimationFrame = (cb) => held.push(cb)
    try {
      const errors = []
      for (const y of [16, 36, 12]) {
        scrollTo(0, y)
        await next()
        await next()
        errors.push(Math.abs(first + el.getBoundingClientRect().top + 96 - field.getBoundingClientRect().top))
      }
      return errors
    } finally {
      animation.play()
      window.requestAnimationFrame = raf
      held.forEach((cb) => raf.call(window, cb))
    }
  })
  expect(Math.max(...offsets)).toBeLessThan(1)
  await expect.poll(() => canvas.evaluate((el) => Math.abs(el.getBoundingClientRect().top + 96))).toBeLessThan(1)
  await page.locator('#projects footer button').first().press('Enter')
  await expect(page.locator('#projects .neui-catalog')).toHaveCSS('height', '8064px')
  await page.evaluate(() => scrollTo(0, 3200))
  await expect.poll(() => canvas.evaluate((el) => el.getAnimations().length)).toBe(1)
  await expect(canvas).toHaveCount(1)
  await page.evaluate(() => scrollTo(0, 0))
  await page.locator('#projects input[type=search]').press('Escape')
  await expect.poll(() => canvas.evaluate((el) => el.getAnimations().length)).toBe(1)
})

for (const mode of ['document', 'fixed']) {
  test(`a held ${mode} frame covers both viewport edges through fast flings and reversals`, async ({ page }) => {
    await page.goto('./iframe.html?id=utilities-kit--frame&viewMode=story&timeline=' + mode)
    const canvas = page.locator('canvas.digest-material')
    await expect(page.locator('.neui-ridge > label')).toHaveCount(144)
    await page.evaluate(() => scrollTo(0, 3200))
    await expect.poll(() => canvas.evaluate(el =>
      (el.getAnimations()[0]?.effect as KeyframeEffect | undefined)?.getKeyframes().length)).toBe(4)
    // Simulate a containing block still sized for a visible 56px toolbar
    // while the browser is already displaying the full viewport.
    await canvas.evaluate(el => {
      const block = document.createElement('div')
      block.style.cssText = 'position:' + getComputedStyle(el).position + ';top:0;left:0;width:100%;height:calc(100% - 56px);transform:translateZ(0)'
      el.before(block)
      block.append(el)
    })
    const positions = await canvas.evaluate(async el => {
      const raf = window.requestAnimationFrame
      const next = () => new Promise(resolve => raf.call(window, resolve))
      const held: FrameRequestCallback[] = []
      window.requestAnimationFrame = cb => held.push(cb)
      try {
        const results = []
        for (const delta of [72, 350, -350, -72, 0]) {
          scrollTo(0, 3200 + delta)
          // Let the compositor sample the new scroll position while rendering is held.
          for (let i = 0; i < 4; i++) await next()
          const rect = el.getBoundingClientRect()
          results.push([Math.round(rect.top), Math.round(rect.bottom - innerHeight)])
        }
        return results
      } finally {
        window.requestAnimationFrame = raf
        held.forEach(cb => raf.call(window, cb))
      }
    })
    // Both sides of the full-screen ridge are pinned, so a held frame must
    // retain its exact origin, including through a reversal.
    expect(positions).toEqual(Array(5).fill([-96, 96]))
  })
}

test('browsers without ScrollTimeline retain the fixed canvas', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'ScrollTimeline', { value: undefined }))
  await page.goto(url)
  const canvas = page.locator('canvas.digest-material')
  await expect(canvas).toHaveJSProperty('width', 390)
  await page.evaluate(() => scrollTo(0, 40))
  expect(await canvas.evaluate((el) => [el.getBoundingClientRect().top, el.getAnimations().length])).toEqual([0, 0])
})

test('a changing mobile scrollport preserves the caption baseline throughout the document', async ({ browser }) => {
  test.setTimeout(60_000)
  const page = await browser.newPage({ viewport: { width: 390, height: 758 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
  try {
    // Model a layout viewport that differs from the native scroll timeline.
    await page.addInitScript(() => {
      const read = Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight')!.get!
      Object.defineProperty(Element.prototype, 'clientHeight', {
        configurable: true,
        get() {
          const h = read.call(this)
          return this === document.scrollingElement ? h - 67 : h
        },
      })
      Object.defineProperty(navigator, 'gpu', { value: undefined })
    })
    await page.goto(url)
    const canvas = page.locator('canvas.digest-material')
    await expect.poll(() => canvas.evaluate(el => el.getAnimations().length)).toBe(1)
    await page.evaluate(() => document.fonts.ready)
    await expect(canvas).toHaveCSS('position', 'absolute')
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
    await expect.poll(() => page.evaluate(() =>
      Math.abs(document.querySelector('main')!.getBoundingClientRect().bottom - innerHeight))).toBeLessThan(1)
    for (const [height, y] of [[758, 800], [825, 1350], [758, 2000], [825, 800], [758, 0]]) {
      await page.setViewportSize({ width: 390, height })
      await page.evaluate(y => scrollTo(0, y), y)
      await expect.poll(() => canvas.evaluate(el => {
        const animation = el.getAnimations()[0]
        const effect = animation.effect as KeyframeEffect
        const first = effect.getKeyframes().find(k => k.computedOffset > 0)!
        const anchor = parseFloat(String(first.translate).split(' ').at(-1)!)
        const label = [...document.querySelectorAll('.neui-caption')].find(node => {
          const top = node.getBoundingClientRect().top
          return top > 0 && top < innerHeight
        })!
        const top = label.closest('.neui-ridge')!.getBoundingClientRect().top
        const edge = top + el.getBoundingClientRect().top + 96
        return Math.max(Math.abs(anchor - scrollY), Math.abs(edge - label.getBoundingClientRect().bottom))
      }), { timeout: 10000 }).toBeLessThan(1)
    }
  } finally {
    await page.close()
  }
})

for (const height of [360, 706]) {
  test('sticky arcs and moving dates stay aligned on a held frame at height ' + height, async ({ page }) => {
    await page.setViewportSize({ width: height === 360 ? 672 : 390, height })
    await page.goto(url)
    const field = page.locator('.neui-ridge:has(input[name="frequency"])')
    const head = field.locator('header')
    await expect(head).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await field.locator('input').nth(1).focus()
    await field.evaluate(el => scrollBy(0, el.getBoundingClientRect().top + 36))
    await expect.poll(() => head.evaluate(el => el.getBoundingClientRect().top)).toBeCloseTo(40)
    const canvas = page.locator('canvas.digest-material')
    await expect.poll(() => canvas.evaluate(el => Math.abs(el.getBoundingClientRect().top + 96))).toBeLessThan(1)
    await expect(page.locator('.digest-cap:not(.digest-lower)')).toBeVisible()
    if (height === 706) await expect(page.locator('.digest-lower')).toBeVisible()
    // Verify that the copied arc and the wall extension carry real material,
    // including the scanlines on either side of the scrolling cut.
    await expect.poll(() => head.evaluate(el => {
      const { left, right } = el.getBoundingClientRect()
      const strips = document.querySelectorAll<HTMLCanvasElement>('.digest-cap:not([hidden]) canvas')
      return Array.from(strips).every(strip => {
        const lower = !!strip.closest('.digest-lower')
        const ctx = strip.getContext('2d')!
        const ink = (x: number, y: number) => ctx.getImageData(x - 3, y, 7, 1).data.some((v, i) => i % 4 === 3 && v > 4)
        const arc = lower ? strip.height - 12 : 12
        const seam = lower ? 96 : strip.height - 96
        return [-1, 0, 1].some(d => ink(right - 70, arc + d)) &&
          [-2, -1, 0, 1].every(d => ink(left, seam + d) && ink(right, seam + d))
      })
    })).toBe(true)
    const drift = await head.evaluate(async el => {
      const cap = document.querySelector('.digest-cap canvas')!
      const foot = document.querySelector('#channels footer')!
      const lower = document.querySelector('.digest-lower canvas')!
      const date = document.querySelector('#date')!
      const initial = date.getBoundingClientRect().top
      const layer = document.querySelector('canvas.digest-material')!
      const raf = window.requestAnimationFrame
      const next = () => new Promise(resolve => raf.call(window, resolve))
      const held: FrameRequestCallback[] = []
      const start = scrollY
      const errors = []
      window.requestAnimationFrame = cb => held.push(cb)
      try {
        for (const delta of [32, -28, 12, 0]) {
          scrollTo(0, start + delta)
          await next()
          await next()
          errors.push(Math.abs(cap.getBoundingClientRect().top + 12 - el.getBoundingClientRect().top))
          errors.push(Math.abs(layer.getBoundingClientRect().top + 96 + initial - date.getBoundingClientRect().top))
          errors.push(Math.abs(cap.parentElement!.parentElement!.getBoundingClientRect().bottom -
            layer.getBoundingClientRect().top - parseFloat((layer as HTMLElement).style.clipPath.slice(6))))
          if (innerHeight === 706) {
            errors.push(Math.abs(lower.getBoundingClientRect().bottom - 12 - foot.getBoundingClientRect().bottom))
          }
        }
      } finally {
        window.requestAnimationFrame = raf
        held.forEach(cb => raf.call(window, cb))
      }
      return errors
    })
    expect(Math.max(...drift)).toBeLessThan(1)
    await field.evaluate(el => scrollBy(0, el.getBoundingClientRect().bottom - 66))
    await expect.poll(() => head.evaluate(el => el.getBoundingClientRect().top)).toBeLessThan(40)
    await expect(page.locator('.digest-cap:not(.digest-lower)')).toBeHidden()
  })
}

for (const side of ['lower', 'upper']) {
  test('the ' + side + ' arc stays attached through a fling beyond the painted margin', async ({ page }) => {
    await page.goto(url)
    const field = page.locator('#priority')
    const lower = side === 'lower'
    const control = field.locator(lower ? 'footer' : 'header')
    await field.locator('footer button').first().press('Enter')
    await expect(field.locator('.neui-catalog')).toHaveCSS('height', '8064px')
    await page.evaluate(() => document.fonts.ready)
    await field.evaluate((el, lower) => {
      const rect = el.getBoundingClientRect()
      scrollBy(0, lower ? rect.top - 240 : rect.bottom - innerHeight + 240)
    }, lower)
    const selector = lower ? '.digest-lower' : '.digest-cap:not(.digest-lower)'
    const cap = page.locator(selector)
    await expect(cap).toBeVisible()
    await expect.poll(() => cap.evaluate((node, lower) => {
      const rect = node.querySelector('canvas')!.getBoundingClientRect()
      return Math.abs(lower ? rect.bottom - innerHeight : rect.top - 28)
    }, lower)).toBeLessThan(1)
    const errors = await control.evaluate(async (el, { lower, selector }) => {
      const cap = document.querySelector<HTMLElement>(selector)!
      const strip = cap.querySelector('canvas')!
      const layer = document.querySelector<HTMLElement>('.digest-material')!
      const raf = window.requestAnimationFrame
      const next = () => new Promise(resolve => raf.call(window, resolve))
      const held: FrameRequestCallback[] = []
      const start = scrollY
      const errors = []
      window.requestAnimationFrame = cb => held.push(cb)
      try {
        for (const delta of [-64, -160, -340, 140, -120, 0]) {
          scrollTo(0, start + (lower ? delta : -delta))
          await next()
          await next()
          const crop = layer.style.clipPath.slice(6).split(' ')
          const bounds = layer.getBoundingClientRect()
          const seam = lower ? bounds.bottom - parseFloat(crop[2]) : bounds.top + parseFloat(crop[0])
          const edge = el.getBoundingClientRect()[lower ? 'bottom' : 'top']
          const arc = strip.getBoundingClientRect()
          const rect = cap.getBoundingClientRect()
          errors.push([
            Math.abs((lower ? arc.bottom - 12 : arc.top + 12) - edge),
            Math.abs((lower ? rect.top : rect.bottom) - seam),
            Math.max(0, rect.top - edge, edge - rect.bottom),
          ])
        }
      } finally {
        window.requestAnimationFrame = raf
        held.forEach(cb => raf.call(window, cb))
      }
      return errors
    }, { lower, selector })
    expect(errors.filter(sample => Math.max(...sample) >= 1)).toEqual([])
  })
}

test('fractional toolbar offsets keep a short field attached to the visible footer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 706 })
  await page.goto(url)
  const field = page.locator('#channels')
  await expect(field).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await field.evaluate(el => scrollBy(0, el.getBoundingClientRect().top - 560))
  const lower = page.locator('.digest-lower')
  await expect(lower).toBeVisible()
  for (const hidden of [0.1, 21.3, 0]) {
    await page.evaluate(height => {
      Object.defineProperty(visualViewport!, 'height', { configurable: true, value: innerHeight - height })
      visualViewport!.dispatchEvent(new Event('resize'))
    }, hidden)
    await expect.poll(() => field.evaluate(el => {
      const strip = document.querySelector('.digest-lower canvas')!
      const foot = el.querySelector('footer')!.getBoundingClientRect().bottom
      return Math.max(Math.abs(foot - visualViewport!.height + 12), Math.abs(strip.getBoundingClientRect().bottom - 12 - foot))
    })).toBeLessThan(1)
  }
})

for (const pinned of [false, true]) {
  test('toolbar and footer share one inset during a held ' + (pinned ? 'pinned' : 'moving') + ' frame', async ({ page }) => {
    await page.goto(url)
    const field = page.locator('#projects')
    await field.locator('footer button').press('Enter')
    await expect(field.locator('.neui-catalog')).toHaveCSS('height', '8064px')
    await field.evaluate((node, y) => {
      scrollBy(0, node.getBoundingClientRect().top - y)
      Object.defineProperty(visualViewport!, 'height', { configurable: true, value: innerHeight - 60 })
      visualViewport!.dispatchEvent(new Event('resize'))
    }, pinned ? -1200 : 240)
    const arc = page.locator('.digest-lower canvas')
    await expect(arc).toBeVisible()
    await expect.poll(() => arc.evaluate(node => node.getBoundingClientRect().bottom)).toBeCloseTo(784)
    const offsets = await field.evaluate(async node => {
      const strip = document.querySelector('.digest-lower canvas')!
      const foot = node.querySelector('footer')!
      const raf = window.requestAnimationFrame
      const next = () => new Promise(resolve => raf.call(window, resolve))
      const held: FrameRequestCallback[] = []
      const start = scrollY
      const errors = []
      window.requestAnimationFrame = cb => held.push(cb)
      try {
        for (const hidden of [40.3, 0, 60]) {
          scrollTo(0, start + (hidden === 0 ? 140 : (60 - hidden) / 2))
          Object.defineProperty(visualViewport!, 'height', { configurable: true, value: innerHeight - hidden })
          visualViewport!.dispatchEvent(new Event('resize'))
          await next()
          await next()
          const edge = foot.getBoundingClientRect().bottom
          errors.push(Math.abs(strip.getBoundingClientRect().bottom - 12 - edge))
          errors.push(Math.abs(edge + 12 - visualViewport!.height))
        }
      } finally {
        window.requestAnimationFrame = raf
        held.forEach(cb => raf.call(window, cb))
      }
      return errors
    })
    expect(Math.max(...offsets)).toBeLessThan(1)
  })
}

for (const mode of ['direct', 'single', 'double']) {
  test(mode + ' keeps the scroll timeline and isolates reads from the scene', async ({ page }) => {
    await page.addInitScript(() => {
      const proto = CanvasRenderingContext2D.prototype
      const draw = proto.drawImage
      proto.drawImage = function (...args: Parameters<typeof draw>) {
        const source = args[0]
        if (this.canvas.closest('.digest-cap') && source instanceof HTMLCanvasElement) {
          const key = source.matches('.digest-material') ? 'scene' : 'local'
          this.canvas.dataset[key] = String(Number(this.canvas.dataset[key] ?? 0) + 1)
        }
        draw.apply(this, args)
      }
    })
    await page.goto(url + '&perf=1&timeline=' + mode)
    await expect(page.locator('.digest-perf')).toContainText(mode)
    const field = page.locator('#projects')
    await field.locator('footer button').press('Enter')
    await expect(field.locator('.neui-catalog')).toHaveCSS('height', '8064px')
    await field.evaluate(node => scrollBy(0, node.getBoundingClientRect().top + 800))
    const layer = page.locator('.digest-material')
    await expect(layer).toHaveClass(/digest-pinned/)
    expect(await layer.evaluate(el => [el.getBoundingClientRect().height - innerHeight,
      el.getAnimations()[0]?.timeline?.constructor.name])).toEqual([192, 'ScrollTimeline'])
    const lower = page.locator('.digest-lower canvas')
    if (mode === 'direct') {
      await expect(lower).toBeHidden()
      await expect(lower).not.toHaveAttribute('data-scene')
      return
    }
    await expect(lower).toBeVisible()
    const counts = await lower.evaluate(el => [Number(el.dataset.scene), Number(el.dataset.local ?? 0)])
    expect(counts[0]).toBeGreaterThan(0)
    expect(counts[1]).toBe(mode === 'single' ? counts[0] : 0)
  })
}

for (const mode of ['sync', 'top']) for (const pinned of [false, true]) {
  test(mode + ' toolbar alone commits the footer with its ' + (pinned ? 'fixed' : 'moving') + ' contour', async ({ page }) => {
    // Read pixels from the retained WebGL surface after submission.
    await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }))
    await page.goto(url + '&timeline=' + mode)
    const field = page.locator('#projects')
    await field.locator('footer button').press('Enter')
    await expect(field.locator('.neui-catalog')).toHaveCSS('height', '8064px')
    await field.evaluate((el, y) => scrollBy(0, el.getBoundingClientRect().top - y), pinned ? -1200 : 240)
    const layer = page.locator('.digest-material')
    const foot = field.locator('footer')
    if (mode === 'top') await expect(foot).toHaveCSS('bottom', 'auto')
    const edge = () => foot.evaluate(node => node.getBoundingClientRect().bottom)
    await expect.poll(edge).toBeCloseTo(832)
    if (pinned) await expect(layer).toHaveClass(/digest-pinned/)
    else await expect(layer).not.toHaveClass(/digest-pinned/)
    await expect(page.locator('.digest-cap:visible')).toHaveCount(0)
    for (const hidden of [60, 19.5, 0, -36, 0]) {
      const held = await foot.evaluate(async (node, hidden) => {
        const raf = window.requestAnimationFrame
        const queued: FrameRequestCallback[] = []
        const next = () => new Promise(resolve => raf.call(window, resolve))
        await next()
        const previous = node.getBoundingClientRect().bottom
        const y = scrollY
        window.requestAnimationFrame = cb => queued.push(cb)
        try {
          Object.defineProperty(visualViewport!, 'height', { configurable: true, value: innerHeight - hidden })
          visualViewport!.dispatchEvent(new Event('resize'))
          await next()
          await next()
          return [scrollY - y, node.getBoundingClientRect().bottom - previous]
        } finally {
          window.requestAnimationFrame = raf
          queued.forEach(cb => raf.call(window, cb))
        }
      }, hidden)
      expect(held).toEqual([0, 0])
      await expect.poll(edge).toBeCloseTo(832 - hidden)
      await expect.poll(() => foot.evaluate(node => {
        const layer = document.querySelector<HTMLCanvasElement>('.digest-material')!
        const bounds = layer.getBoundingClientRect()
        const rect = node.getBoundingClientRect()
        const sample = document.createElement('canvas')
        sample.width = 1
        sample.height = 5
        const ctx = sample.getContext('2d')!
        ctx.drawImage(layer, bounds.left - rect.right + 80, bounds.top - rect.bottom + 2, bounds.width, bounds.height)
        return ctx.getImageData(0, 0, 1, 5).data.some((value, i) => i % 4 === 3 && value > 4)
      })).toBe(true)
    }
  })
}

test('top anchored footer releases at the natural end of the second catalogue', async ({ page }) => {
  await page.goto(url + '&timeline=top')
  const field = page.locator('#priority')
  const foot = field.locator('footer')
  await expect(foot).toHaveCSS('bottom', 'auto')
  await foot.locator('button').first().press('Enter')
  await expect(field.locator('.neui-catalog')).toHaveCSS('height', '8064px')
  for (const target of [1500, 620, 1500]) {
    await field.evaluate((el, y) => scrollBy(0, el.getBoundingClientRect().bottom - y), target)
    await expect.poll(() => field.evaluate(el => {
      const expected = Math.min(832, el.getBoundingClientRect().bottom)
      return Math.abs(el.querySelector('footer')!.getBoundingClientRect().bottom - expected)
    })).toBeLessThan(1)
  }
})

test('frame samples the delivery footer after mixed scroll and viewport events', async ({ page }) => {
  await page.goto(url + '&timeline=frame')
  const field = page.locator('#sequence')
  const footer = field.locator('footer')
  await expect(footer).toHaveCSS('bottom', 'auto')
  await field.evaluate(el => scrollBy(0, el.getBoundingClientRect().top - 690))
  const canvas = page.locator('.digest-material')
  await expect(canvas).toHaveClass(/digest-pinned/)
  const bottom = () => footer.evaluate(el => el.getBoundingClientRect().bottom)
  await expect.poll(bottom).toBeCloseTo(832)
  const held = await footer.evaluate(async el => {
    const raf = window.requestAnimationFrame
    const queued: FrameRequestCallback[] = []
    const next = () => new Promise(resolve => raf.call(window, resolve))
    await next()
    window.requestAnimationFrame = cb => queued.push(cb)
    try {
      const viewport = visualViewport!
      Object.defineProperty(viewport, 'height', { configurable: true, value: 800 })
      viewport.dispatchEvent(new Event('resize'))
      scrollBy(0, 20)
      // The final viewport value is available at measure time, before
      // the browser delivers its next visualViewport notification.
      Object.defineProperty(viewport, 'height', { configurable: true, value: 786 })
      await next()
      await next()
      return [el.getBoundingClientRect().bottom, document.querySelector('.digest-material')!.getBoundingClientRect().top]
    } finally {
      window.requestAnimationFrame = raf
      queued.forEach(cb => raf.call(window, cb))
    }
  })
  expect(held).toEqual([832, -96])
  await expect.poll(bottom).toBeCloseTo(774)
  await field.evaluate(el => scrollBy(0, el.getBoundingClientRect().bottom - 600))
  await expect.poll(() => field.evaluate(el => Math.abs(
    el.getBoundingClientRect().bottom - el.querySelector('footer')!.getBoundingClientRect().bottom,
  ))).toBeLessThan(1)
})

test('either sticky arc holds the submitted frame without a footer and releases in flow', async ({ page }) => {
  await page.goto(url + '&timeline=edges')
  const field = page.locator('#schedule .neui-ridge').first()
  await expect(field).toHaveClass(/ls-sticky/)
  await expect(field.locator('footer')).toHaveCount(0)
  // Leave room on both sides so a neighbouring sticky field cannot pin the layer.
  await field.evaluate(el => { el.style.marginBlock = '1000px' })
  const layer = page.locator('.digest-material')
  for (const top of [670, -30]) {
    await field.evaluate((el, y) => scrollBy(0, el.getBoundingClientRect().top - y), top)
    await expect(layer).toHaveClass(/digest-pinned/)
    const offsets = await layer.evaluate(async el => {
      const raf = window.requestAnimationFrame
      const queued: FrameRequestCallback[] = []
      const next = () => new Promise(resolve => raf.call(window, resolve))
      await next()
      const origin = el.getBoundingClientRect().top
      window.requestAnimationFrame = cb => queued.push(cb)
      try {
        const deltas = []
        for (const dy of [20, -20]) {
          scrollBy(0, dy)
          await next()
          await next()
          deltas.push(el.getBoundingClientRect().top - origin)
        }
        return deltas
      } finally {
        window.requestAnimationFrame = raf
        queued.forEach(cb => raf.call(window, cb))
      }
    })
    expect(offsets).toEqual([0, 0])
    await field.evaluate(el => scrollBy(0, el.getBoundingClientRect().top - 240))
    await expect(layer).not.toHaveClass(/digest-pinned/)
  }
})
