import { frameSummary, meetsBudget, readActor } from '@neui-tools/landscape/benchmark'

export const budgetKey = 'neui-cloth-overlap-v6'
export function stressPose(i, time, w, h) {
  const k = i * 2.39996323,
    phase = time * 0.74 + k,
    unit = Math.min(w, h)
  const radius = unit * (0.081 + (0.055 * (i % 13)) / 12)
  // Every stamp has the centre in its footprint throughout the run.
  return {
    x: w / 2 + radius * 0.67 * Math.sin(phase * 1.1 + k),
    y: h / 2 + radius * 0.6 * Math.cos(phase + k * 0.13),
    w: radius * 2.2,
    h: radius * 2,
    e: (i % 4 === 0 ? -1 : 1) * (3 + (i % 17)),
  }
}
export function stressHost(i, w, h) {
  const p = stressPose(i, 0, w, h),
    node = document.createElement('div')
  node.className = 'stamp'
  node.style.cssText =
    'width:' +
    p.w +
    'px;height:' +
    p.h +
    'px;border-width:2px;border-radius:' +
    (i % 2 ? '50%' : '29%') +
    ';--neui-elevation:' +
    p.e +
    'px;--neui-support:suspended;--neui-contact:fill;--neui-bevel:1px;'
  if (i < 2) {
    node.style.setProperty('--neui-light-strength', '1.4')
    node.style.setProperty('--neui-light-color', i ? '#86cfc6' : '#f1bd76')
    node.style.setProperty('--neui-light-length', i ? '100%' : '28%')
  }
  return node
}
function nextFrame(signal) {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const cancel = () => {
      cancelAnimationFrame(id)
      reject(signal.reason)
    }
    const id = requestAnimationFrame((timestamp) => {
      signal.removeEventListener('abort', cancel)
      resolve(timestamp)
    })
    signal.addEventListener('abort', cancel, { once: true })
  })
}
function viewportCheck(board, gl, signal, w, h, dpr) {
  return () => {
    signal.throwIfAborted()
    if (document.hidden) throw Error('Вкладка скрыта')
    const box = board.getBoundingClientRect()
    if (Math.abs(box.width - w) > 0.1 || Math.abs(box.height - h) > 0.1 || dpr !== devicePixelRatio)
      throw Error('Размер сцены изменился')
    if (gl.isContextLost()) throw Error('Контекст WebGL потерян')
    return box
  }
}

async function completedFrame(gl, signal, check) {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  if (!fence) throw Error('Не удалось поставить метку GPU')
  gl.flush()
  const deadline = performance.now() + 30000
  try {
    while (true) {
      const timestamp = await nextFrame(signal)
      check()
      const state = gl.clientWaitSync(fence, 0, 0)
      if (state === gl.WAIT_FAILED) throw Error('Не удалось дождаться GPU')
      if (state !== gl.TIMEOUT_EXPIRED) return timestamp
      if (performance.now() > deadline) throw Error('GPU не завершил кадр за 30 с')
    }
  } finally {
    gl.deleteSync(fence)
  }
}

export async function runComparison({ renderer, board, material, angle, light, signal, progress }) {
  const gl = renderer.gl,
    area = board.getBoundingClientRect(),
    { width: w, height: h } = area
  const dpr = window.devicePixelRatio,
    group = document.createElement('div')
  group.style.cssText = 'position:absolute;inset:0;pointer-events:none'
  const nodes = Array.from({ length: 256 }, (_, i) => stressHost(i, w, h))
  group.append(...nodes)
  board.append(group)
  const report = {
    schema: budgetKey,
    figures: 256,
    lighting: 'directional studio light, one arc and one closed contour, height-field shadows',
    keyPower: 1,
    keyAngle: angle,
    cssPixels: [w, h],
    pixelRatio: Math.min(2, dpr),
    startedAt: new Date().toISOString(),
    renderer: gl.getParameter(gl.RENDERER),
    cases: [],
  }
  const indices = nodes.map((_, i) => i)
  const check = viewportCheck(board, gl, signal, w, h, dpr)
  function draw(frame, smooth) {
    const box = check()
    for (const i of indices) {
      const p = stressPose(i, frame / 60, w, h)
      nodes[i].style.transform = 'translate(' + (p.x - p.w / 2) + 'px,' + (p.y - p.h / 2) + 'px)'
    }
    renderer.draw(
      nodes.map((n) => readActor(n, box, material)),
      w,
      h,
      { dpr, smooth, angle, light },
    )
  }
  function presented(frame, smooth) {
    draw(frame, smooth)
    return completedFrame(gl, signal, check)
  }
  try {
    for (const smooth of [false, true]) {
      const label = smooth ? 'Сглаженные стыки' : 'Обычные стыки'
      progress(label + ' · прогрев')
      const start = performance.now()
      let frame = 0,
        previous = await presented(frame++, smooth)
      while (performance.now() - start < 850) previous = await presented(frame++, smooth)
      progress(label + ' · измерение')
      const intervals = [],
        began = previous
      frame = 0
      while (previous - began < 3200) {
        const t = await presented(frame++, smooth)
        intervals.push(t - previous)
        previous = t
      }
      report.cases.push({ smooth, ...frameSummary(intervals), intervalsMs: intervals })
    }
    report.bufferPixels = [gl.drawingBufferWidth, gl.drawingBufferHeight]
    report.enableSmoothing = meetsBudget(report.cases[1])
    return report
  } finally {
    group.remove()
  }
}

const motionLights = [
  { at: 0.6, length: 0.34, power: 5, color: '#ffb888' },
  { at: 0.12, length: 0.22, power: 4, color: '#98dcff' },
  { at: 0.64, length: 0.38, power: 5.5, color: '#99f6e8' },
  { at: 0.14, length: 0.2, power: 4.7, color: '#ee91bc' },
]
function twoLightShapes(w, h) {
  const scale = Math.min(w / 364, h / 236, 1.5)
  return [
    [-28, -10, 155, 17, 14],
    [34, 23, 132, 11, -7],
  ].map(([x, y, d, border, elevation], i) => ({
    x: w / 2 + x * scale,
    y: h / 2 + y * scale,
    d: d * scale,
    border: border * scale,
    elevation: elevation * scale,
    bevel: 2 * scale,
    lights: motionLights.slice(i * 2, i * 2 + 2).map((source, j) => ({
      ...source,
      turnsPerSecond: 0.42 * (i * 2 + j + 1),
    })),
  }))
}

export function manyLightScene(w, h) {
  const count = 128
  const cols = Math.max(1, Math.min(count, Math.ceil(Math.sqrt((count * w) / h))))
  const rows = Math.ceil(count / cols)
  const cellW = w / cols, cellH = h / rows
  const d = 0.76 * Math.min(cellW, cellH)
  return Array.from({ length: count }, (_, i) => ({
    x: ((i % cols) + 0.5) * cellW,
    y: (Math.floor(i / cols) + 0.5) * cellH,
    d,
    border: d * 0.16,
    elevation: d * (i % 2 ? -0.07 : 0.11),
    bevel: Math.min(1.5, d * 0.035),
    lights: [0, 1].map((slot) => {
      const index = i * 2 + slot
      return {
        at: (index * 0.618033988749895) % 1,
        length: slot ? 0.24 : 0.18,
        power: slot ? 1.4 : 1.6,
        color: motionLights[index % motionLights.length].color,
        turnsPerSecond: (slot ? -1 : 1) * (0.32 + (index % 17) * 0.019),
      }
    }),
  }))
}

export function movingLightAt(source, seconds) {
  const position = source.at + source.turnsPerSecond * seconds
  return position - Math.floor(position)
}

function motionHost({ x, y, d, border, elevation, bevel }) {
  const node = document.createElement('div')
  node.className = 'stamp'
  Object.assign(node.style, {
    width: d + 'px',
    height: d + 'px',
    borderWidth: border + 'px',
    borderRadius: '50%',
    transform: 'translate(' + (x - d / 2) + 'px,' + (y - d / 2) + 'px)',
  })
  for (const [k, v] of Object.entries({
    contact: 'contour',
    support: 'suspended',
    elevation: elevation + 'px',
    bevel: bevel + 'px',
    'face-curvature': '0',
    'contour-width': 'auto',
  })) node.style.setProperty('--neui-' + k, v)
  return node
}

export async function runLightMotion({ renderer, board, material, light, smooth, signal, progress, manyLights = false }) {
  const { gl } = renderer, box = board.getBoundingClientRect()
  const { width: w, height: h } = box, dpr = devicePixelRatio
  const scene = manyLights ? manyLightScene(w, h) : twoLightShapes(w, h)
  const nodes = scene.map(motionHost)
  const lamps = scene.flatMap((shape, i) => shape.lights.map((source, slot) => ({
    source, css: nodes[i].style, suffix: slot ? '-2' : '',
  })))
  const check = viewportCheck(board, gl, signal, w, h, dpr)
  const report = {
    schema: manyLights ? 'neui-light-motion-256-v1' : 'neui-light-motion-v1',
    figures: scene.length,
    lights: manyLights ? lamps.map(({ source }) => source) : motionLights,
    turnsPerSecond: lamps.map(({ source }) => source.turnsPerSecond),
    keyAngle: 315,
    keyPower: 1,
    theme: light ? 'light' : 'dark',
    cssPixels: [w, h],
    pixelRatio: Math.min(dpr, 2),
    startedAt: new Date().toISOString(),
    renderer: gl.getParameter(gl.RENDERER),
    smooth,
    cases: [],
  }
  const cases = manyLights
    ? [
        { label: '256 точек', points: true, both: true },
        { label: '256 дуг', points: false, both: true },
      ]
    : [
        { label: 'Две дуги', points: false, both: false },
        { label: 'Четыре дуги', points: false, both: true },
        { label: 'Две точки', points: true, both: false },
      ]
  board.append(...nodes)
  try {
    for (const { label, points, both } of cases) {
      const active = lamps.filter(({ suffix }) => both || !suffix)
      for (const { source, css, suffix } of lamps) {
        css.setProperty('--neui-light-strength' + suffix, both || !suffix ? source.power : 0)
        css.setProperty('--neui-light-length' + suffix, (points ? 0 : source.length * 100) + '%')
        css.setProperty('--neui-light-color' + suffix, source.color)
      }
      const present = async (time) => {
        const area = check()
        for (const { source, css, suffix } of active)
          css.setProperty('--neui-light-at' + suffix, movingLightAt(source, time) * 100 + '%')
        renderer.draw(
          nodes.map((n) => readActor(n, area, material)),
          w,
          h,
          { dpr, light, smooth, angle: 315, keyPower: 1 },
        )
        return completedFrame(gl, signal, check)
      }
      progress(label + ' · первый кадр')
      await nextFrame(signal)
      const submitted = performance.now()
      const start = await present(0), firstFrameMs = performance.now() - submitted
      progress(label + ' · движение света')
      const intervals = []
      let previous = start
      while (previous - start < 3600) {
        const next = await present((previous - start + 1000 / 60) / 1000)
        intervals.push(next - previous)
        previous = next
      }
      const stats = frameSummary(intervals)
      report.cases.push({
        label,
        activeSources: active.length,
        shape: points ? 'point' : 'arc',
        ...stats,
        p95: manyLights && intervals.length < 20 ? null : stats.p95,
        firstFrameMs,
        lateFrames: intervals.filter((t) => t > 17.1).length,
        meets60: meetsBudget(stats),
        intervalsMs: intervals,
      })
    }
    report.bufferPixels = [gl.drawingBufferWidth, gl.drawingBufferHeight]
    return report
  } finally {
    nodes.forEach((n) => n.remove())
  }
}
