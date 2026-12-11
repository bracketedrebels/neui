import config from 'virtual:neui-landscape'
import { mountLandscape } from '@neui-tools/landscape'
import { benchmarkAccess, clamp, readActor, cornerExponent, roundedBox, roundedPath, squircleCorner } from '@neui-tools/landscape/benchmark'
import { createControls } from './controls.js'
import { budgetKey, runComparison, runLightMotion } from './benchmark.js'

const landscape = mountLandscape(document, config)
const engine = benchmarkAccess(document)
const { material } = engine
const $ = (id) => document.getElementById(id)
const board = $('board'),
  hosts = $('hosts'),
  handleLayer = $('handles')
const params = new URLSearchParams(location.search)
const demo = params.get('demo')
const shadowDemo = demo === 'cast-light'
const ringDemo = demo === 'taut-ring'
const edgeDemo = demo === 'groove-edge'
const opticsDemo = edgeDemo || ['thin-groove', 'even-arc', 'self-light'].includes(demo)
const independentDemo = demo === 'independent-lights'
const initialAngle = edgeDemo ? 330 : opticsDemo ? 0 : 315
const initialSelection = shadowDemo || ringDemo || independentDemo ? 0 : 1
const initialKeyPower = shadowDemo ? 0.36 : 1
const root = document.documentElement
const themeButtons = [...$('theme').querySelectorAll('button')]
let theme = root.dataset.theme,
  selected = initialSelection,
  states = [],
  run,
  drag,
  downloadUrl,
  report
let angle = initialAngle,
  keyPower = initialKeyPower,
  sceneSize = '',
  smooth = false,
  gpuReady = false
const actorNodes = [],
  handles = []
function defaults() {
  const { width, height } = board.getBoundingClientRect()
  const size = Math.round(Math.min(252, width * 0.59, height * 0.66))
  const outer = Math.round(size * 0.205),
    inner = Math.round(size * 0.058)
  const base = {
    x: 50,
    y: 50,
    kind: 'squircle',
    radius: null,
    support: 'suspended',
    castShadow: true, receiveLight: true,
    contact: 'contour',
    auto: true,
    curve: 0.1,
    bevel: 3,
    width0: null,
    width1: null,
    at0: 64,
    length0: 24,
    power0: 0.95,
    color0: '#f4c38b',
    at1: 14,
    length1: 0,
    power1: 0,
    color1: '#9fd7d0',
  }
  const a = { ...base, w: size, h: size, e: 16, border: outer, thickness: outer }
  const b = {
    ...base,
    w: Math.round(size * 0.855),
    h: Math.round(size * 0.855),
    e: -7,
    support: 'backed',
    bevel: 2,
    curve: 0,
    border: inner,
    thickness: inner,
    at0: 14,
    length0: 38,
    power0: 1.55,
    color0: '#9bd8ce',
  }
  if (shadowDemo) {
    const scale = size / 252
    Object.assign(a, {
      x: 50 - (85 * scale * 100) / width,
      y: 50 + (12 * scale * 100) / height,
      w: 104 * scale,
      h: 104 * scale,
      radius: 47 * scale,
      border: 3 * scale,
      contact: 'fill',
      e: 25 * scale,
      bevel: 9 * scale,
      curve: 0.28,
      at0: 25,
      length0: 0,
      power0: 3.8,
      color0: '#ff914f',
    })
    Object.assign(b, {
      x: 50 + (31 * scale * 100) / width,
      y: 50 - (6 * scale * 100) / height,
      w: 54 * scale,
      h: 72 * scale,
      radius: 25 * scale,
      border: 3 * scale,
      contact: 'fill',
      e: 14 * scale,
      bevel: 4 * scale,
      curve: 0.75,
      support: 'suspended',
      power0: 0,
    })
  }
  if (ringDemo) {
    Object.assign(a, { curve: -0.37, bevel: 0 })
    Object.assign(b, { x: 82, y: 74, w: size * 0.22, h: size * 0.22, e: 0, power0: 0 })
  }
  if (opticsDemo) {
    const scale = Math.min(1, size / 156)
    const groove = edgeDemo || demo === 'thin-groove'
    Object.assign(a, {
      w: 156 * scale,
      h: 156 * scale,
      contact: 'fill',
      e: 16 * scale,
      curve: 0,
      bevel: 3 * scale,
      power0: 0,
    })
    Object.assign(b, {
      x: 50 - (49.5 * scale * 100) / width,
      y: 50 + (42 * scale * 100) / height,
      w: 133 * scale,
      h: 133 * scale,
      e: (groove ? -5 : 19) * scale,
      border: (groove ? 2 : 4) * scale,
      thickness: (groove ? 2 : 4) * scale,
      bevel: 2 * scale,
      length0: demo === 'self-light' ? 0 : 100,
      power0: groove ? 5.5 : 4,
    })
    if (edgeDemo) {
      // Leave a gap on the upper-right wall so both the dark groove and the filament are visible.
      Object.assign(a, { w: 194 * scale, h: 194 * scale })
      Object.assign(b, {
        x: 50, y: 50, w: 161.5 * scale, h: 161.5 * scale,
        at0: 14.5, length0: 85, power0: 4.5, bevel: 3 * scale,
      })
    }
  }
  if (demo === 'svg-shape') {
    Object.assign(a, { x: 29, w: size * 0.74, h: size * 0.74, contact: 'fill', e: 9, power0: 0 })
    Object.assign(b, {
      x: 70,
      w: size * 0.75,
      h: size * 0.75,
      kind: 's',
      contact: 'fill',
      length0: 100,
      color0: '#f4c38b',
    })
  }
  // Keep the original pairs of lit arcs in the ring studies. These are just
  // initial values: each edge's subsequent edits belong to its own lamp.
  if (!opticsDemo) {
    for (const shape of [a, b]) {
      if (shape.contact === 'contour' && shape.power0 > 0) {
        Object.assign(shape, { at1: shape.at0, length1: shape.length0, power1: shape.power0, color1: shape.color0 })
      }
    }
  }
  if (independentDemo) {
    const scale = Math.min(1, size / 156)
    Object.assign(a, {
      x: 50 - (70 * scale * 100) / width,
      y: 50 - (6 * scale * 100) / height,
      w: 120 * scale,
      h: 120 * scale,
      border: 20 * scale,
      thickness: 20 * scale,
      e: 8 * scale,
      bevel: 2 * scale,
      curve: 0,
      at0: 60,
      length0: 26,
      power0: 1.6,
      color0: '#f4bd86',
      at1: 8,
      length1: 24,
      power1: 1.45,
      color1: '#8ed5ff',
    })
    Object.assign(b, {
      x: 50 + (70 * scale * 100) / width,
      y: 50 + (6 * scale * 100) / height,
      w: 106 * scale,
      h: 106 * scale,
      contact: 'fill',
      support: 'suspended',
      e: -7 * scale,
      bevel: 2 * scale,
      curve: 0,
      at0: 64,
      length0: 0,
      power0: 2.4,
      color0: '#fcab9e',
      at1: 17,
      length1: 0,
      power1: 2.4,
      color1: '#91dfcb',
    })
  }
  for (const shape of [a, b]) shape.radius ??= Math.min(shape.w, shape.h) / 2
  return [a, b]
}
function setTheme(value) {
  theme = value
  root.dataset.theme = value
  for (const button of themeButtons) button.setAttribute('aria-pressed', String(button.value === value))
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--bg').trim()
  invalidate()
}
for (const button of themeButtons) {
  button.onclick = () => {
    root.removeAttribute('data-system-theme')
    setTheme(button.value)
    try {
      localStorage.setItem('neui-surface-theme', theme)
    } catch {}
    const url = new URL(location.href)
    url.searchParams.set('theme', theme)
    history.replaceState(null, '', url)
  }
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', ({ matches }) => {
  if (root.hasAttribute('data-system-theme')) setTheme(matches ? 'dark' : 'light')
})
function position(i, box = board.getBoundingClientRect()) {
  const a = states[i],
    cx = (a.x * box.width) / 100,
    cy = (a.y * box.height) / 100
  actorNodes[i].style.transform = 'translate(' + (cx - a.w / 2) + 'px,' + (cy - a.h / 2) + 'px)'
  const dir = i === 0 ? -1 : 1,
    span = Math.min(a.w, a.h)
  handles[i].style.left = clamp(cx + dir * (a.w * 0.36 + 12), 20, box.width - 20) + 'px'
  handles[i].style.top = clamp(cy + dir * (span * 0.34 + 12), 20, box.height - 20) + 'px'
}
function apply(i) {
  const a = states[i],
    node = actorNodes[i],
    css = node.style
  css.width = a.w + 'px'
  css.height = a.h + 'px'
  css.borderWidth = a.border + 'px'
  const corner = squircleCorner(a.w, a.h, a.radius)
  css.borderRadius = a.kind === 's' ? '0px' : a.radius + 'px'
  css.setProperty('corner-shape', corner)
  css.setProperty('--corner-fallback', corner)
  node.dataset.glyph = a.kind === 's' ? 's' : ''
  node.classList.toggle('neui-cast-shadow', a.castShadow)
  node.classList.toggle('neui-receive-light', a.receiveLight)
  const vars = {
    glyph: a.kind === 's' ? 's' : 'none',
    contact: a.contact,
    support: a.support,
    elevation: a.e + 'px',
    'face-curvature': a.curve,
    bevel: a.bevel + 'px',
    'contour-width': a.auto ? 'auto' : a.thickness + 'px',
  }
  for (const [j, s] of [
    [0, ''],
    [1, '-2'],
  ]) {
    vars['light-width' + s] = a['width' + j] == null ? 'auto' : a['width' + j] + 'px'
    vars['light-at' + s] = a['at' + j] + '%'
    vars['light-length' + s] = a['length' + j] + '%'
    vars['light-strength' + s] = a['power' + j]
    vars['light-color' + s] = a['color' + j]
  }
  for (const [k, v] of Object.entries(vars)) css.setProperty('--neui-' + k, v)
  position(i)
  invalidate()
}
const syncControls = createControls((k, v, input) => {
  if (k) {
    const shape = states[selected]
    if (k === 'w' || k === 'h') {
      const wasFullyRounded = shape.radius === Math.min(shape.w, shape.h) / 2
      const limit = Math.min(k === 'w' ? v : shape.w, k === 'h' ? v : shape.h) / 2
      shape.radius = wasFullyRounded ? limit : Math.min(shape.radius, limit)
    }
    shape[k] = v
    const lamp = /^(at|length|power|color)([01])$/.exec(k)
    if (lamp) {
      const [, key, slot] = lamp,
        name = key === 'power' ? 'strength' : key
      const suffix = slot === '1' ? '-2' : ''
      actorNodes[selected].style.setProperty(
        '--neui-light-' + name + suffix,
        v + (key === 'at' || key === 'length' ? '%' : ''),
      )
      invalidate()
      syncControls(states[selected], input, k)
      return
    }
    apply(selected)
  }
  syncControls(states[selected], input)
})
function select(i) {
  selected = i
  handles.forEach((b, j) => {
    b.dataset.active = j === i
    b.setAttribute('aria-pressed', j === i)
  })
  document.querySelectorAll('[data-actor]').forEach((b, j) => b.setAttribute('aria-pressed', j === i))
  syncControls(states[i])
}
for (let i = 0; i < 2; i++) {
  const n = document.createElement('div')
  n.className = 'stamp neui-landscape'
  n.ariaHidden = 'true'
  hosts.append(n)
  actorNodes.push(n)
  const b = document.createElement('button')
  b.className = 'handle'
  b.type = 'button'
  b.dataset.index = i
  b.setAttribute('aria-label', 'Переместить фигуру ' + 'AB'[i])
  b.setAttribute('aria-describedby', 'stage-hint')
  const letter = document.createElement('span')
  letter.textContent = 'AB'[i]
  b.append(letter)
  handleLayer.append(b)
  handles.push(b)
  b.onclick = () => select(i)
  b.onkeydown = (e) => {
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!delta) return
    e.preventDefault()
    select(i)
    const step = e.shiftKey ? 10 : 1,
      box = board.getBoundingClientRect()
    move(i, states[i].x + (delta[0] * step * 100) / box.width, states[i].y + (delta[1] * step * 100) / box.height)
  }
}
document.querySelectorAll('[data-actor]').forEach((b) => (b.onclick = () => select(+b.dataset.actor)))
function move(i, x, y) {
  states[i].x = clamp(x, 0, 100)
  states[i].y = clamp(y, 0, 100)
  position(i)
  syncControls(states[i])
  invalidate()
}
function inside(path, x, y) {
  let within = false
  for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
    const [ax, ay] = path[j],
      [bx, by] = path[i]
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within
  }
  return within
}
function hit(a, x, y) {
  const px = x - a.x,
    py = y - a.y
  if (a.glyph) {
    const scale = Math.min(a.w, a.h) / 2,
      n = a.glyph.n
    const u = Math.round(((px / scale + 1) * (n - 1)) / 2),
      v = Math.round(((py / scale + 1) * (n - 1)) / 2)
    if (u < 0 || v < 0 || u >= n || v >= n) return false
    const d = a.glyph.grid[v * n + u] * scale
    return d <= 3 && (!a.rim || d >= -a.widths[0] - 3)
  }
  if (!inside(roundedPath(roundedBox(a.w, a.h, a.radii), cornerExponent(a)), px, py)) return false
  const inner = a.rim && roundedBox(a.w, a.h, a.radii, a.widths)
  return !inner || !inside(roundedPath(inner, cornerExponent(a)), px, py)
}
board.onpointerdown = (e) => {
  if (run || drag || !e.isPrimary || e.button !== 0) return
  const box = board.getBoundingClientRect(),
    target = e.target.closest('.handle')
  const i = target
    ? Number(target.dataset.index)
    : [selected, 1 - selected].find((j) =>
        hit(readActor(actorNodes[j], box, material), e.clientX - box.left, e.clientY - box.top),
      )
  if (i === undefined) return
  e.preventDefault()
  select(i)
  handles[i].focus({ preventScroll: true })
  drag = { id: e.pointerId, i, x: e.clientX, y: e.clientY, cx: states[i].x, cy: states[i].y }
  board.setPointerCapture(e.pointerId)
  board.classList.add('dragging')
}
board.onpointermove = (e) => {
  if (drag?.id !== e.pointerId) return
  const box = board.getBoundingClientRect()
  move(drag.i, drag.cx + ((e.clientX - drag.x) * 100) / box.width, drag.cy + ((e.clientY - drag.y) * 100) / box.height)
}
function endDrag() {
  drag = null
  board.classList.remove('dragging')
}
board.onlostpointercapture = board.onpointerup = board.onpointercancel = endDrag
$('align').onclick = () => move(selected, states[1 - selected].x, states[1 - selected].y)
$('reset').onclick = () => {
  states = defaults()
  states.forEach((_, i) => apply(i))
  select(initialSelection)
  angle = initialAngle
  keyPower = initialKeyPower
  showKeyPower()
  showKeyAngle()
  invalidate()
}
function showKeyAngle() {
  $('key').value = angle
  $('key-value').value = angle + '°'
}
$('key').oninput = (e) => {
  angle = +e.target.value
  showKeyAngle()
  invalidate()
}
function showKeyPower() {
  const percent = Math.round(keyPower * 100)
  $('key-power').value = percent
  $('key-power-value').value = percent + '%'
}
$('key-power').oninput = (e) => {
  keyPower = e.target.valueAsNumber / 100
  showKeyPower()
  invalidate()
}
function setBenchEnabled(enabled) {
  for (const id of ['run', 'run-motion', 'run-many-lights']) $(id).disabled = !enabled
}
function budgetId(w, h) {
  const dpr = Math.min(devicePixelRatio, 2),
    gl = engine.renderer?.gl
  return [budgetKey, gl ? gl.getParameter(gl.RENDERER) : '', dpr, Math.round(w * dpr), Math.round(h * dpr)].join(':')
}
function invalidate() {
  root.style.setProperty('--neui-global-light-angle', angle + 'deg')
  root.style.setProperty('--neui-global-light-power', String(keyPower))
  root.style.setProperty('--neui-cloth-theme', theme)
  root.style.setProperty('--neui-smooth-joints', smooth ? 'on' : 'off')
}
document.addEventListener('neui-landscape-status', ({ detail }) => {
  gpuReady = detail.mode === 'webgl2'
  if (!gpuReady && run) run.abort('Контекст WebGL потерян')
  setBenchEnabled(gpuReady && !run)
  const status = $('gpu-status')
  status.hidden = gpuReady
  if (!gpuReady) status.textContent = detail.reason + (detail.mode === 'cpu' ? '. Рельеф и свет рассчитываются на CPU.' : '')
})
const sizes = new ResizeObserver(() => {
  const box = board.getBoundingClientRect(),
    id = budgetId(box.width, box.height)
  if (sceneSize !== id) {
    sceneSize = id
    smooth = false
    let saved
    try {
      saved = localStorage.getItem(id)
      smooth = saved === 'pass'
    } catch {}
    if (!run && engine.renderer)
      $('bench-status').textContent = smooth
        ? 'Сглаживание включено для этого размера сцены.'
        : saved === 'fail'
        ? 'Для этого размера сцены используются обычные стыки.'
        : 'Вложение активно. Замер покажет, укладывается ли сглаживание стыков в 60 FPS.'
    $('dimensions').value = Math.round(box.width) + ' × ' + Math.round(box.height) + ' px'
    states.forEach((_, i) => position(i, box))
  }
  invalidate()
})
sizes.observe(board)
actorNodes.forEach((n) => sizes.observe(n))
function showResult(r) {
  const table = document.createElement('table')
  const head = table.createTHead().insertRow()
  const manyLights = r.schema === 'neui-light-motion-256-v1'
  const motion = manyLights || r.schema === 'neui-light-motion-v1'
  const columns = [motion ? 'Свет' : 'Стыки', 'FPS', 'p50, мс', 'p95, мс']
  if (motion) columns.push('Кадров', '>17,1 мс')
  for (const v of columns) {
    const th = document.createElement('th')
    th.textContent = v
    head.append(th)
  }
  const body = table.createTBody()
  const number = (v) => v.toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  for (const c of r.cases) {
    const row = body.insertRow()
    const values = [
      c.label ?? (c.smooth ? 'Сглаженные' : 'Обычные'),
      number(c.fps),
      number(c.p50),
      c.p95 === null ? '—' : number(c.p95),
    ]
    if (motion) values.push(c.frames, c.lateFrames)
    for (const v of values) row.insertCell().textContent = v
  }
  $('results').replaceChildren(table)
  if (motion) {
    const first = document.createElement('p')
    first.textContent =
      'Первый кадр — ' + r.cases.map((c) => c.label.toLowerCase() + ' ' + number(c.firstFrameMs) + ' мс').join(' · ')
    $('results').append(first)
    if (r.cases.some((c) => c.p95 === null)) {
      const note = document.createElement('p')
      note.textContent = 'Стенд показывает p95 для серий от 20 завершённых кадров. Интервалы всех кадров доступны в JSON.'
      $('results').append(note)
    }
  }
  if (downloadUrl) URL.revokeObjectURL(downloadUrl)
  downloadUrl = URL.createObjectURL(new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' }))
  $('download').href = downloadUrl
  $('download').download = motion ? (manyLights ? 'neui-light-motion-256.json' : 'neui-light-motion.json') : 'neui-overlap-256.json'
  $('download').hidden = false
}
async function benchmark(kind) {
  const renderer = engine.renderer
  if (run || !gpuReady || !renderer) return
  const motion = kind !== 'overlap'
  run = new AbortController()
  engine.suspend()
  endDrag()
  handleLayer.hidden = true
  const controls = [
    document.querySelector('.inspector'),
    document.querySelector('.stage-tools'),
    $('key'),
    $('key-power'),
    $('theme'),
  ]
  controls.forEach((n) => (n.inert = true))
  setBenchEnabled(false)
  $('stop').hidden = false
  try {
    report = await (motion ? runLightMotion : runComparison)({
      manyLights: kind === 'many-lights',
      renderer,
      board,
      material,
      smooth,
      angle,
      light: theme === 'light',
      signal: run.signal,
      progress: (v) => ($('bench-status').textContent = v),
    })
    showResult(report)
    if (motion) {
      const passed = report.cases.filter((c) => c.meets60).map((c) => c.label.toLowerCase())
      $('bench-status').textContent = passed.length
        ? 'В бюджет 60 FPS уложились ' + passed.join(', ') + '.'
        : 'Бюджет 60 FPS превышен во всех измеренных режимах.'
    } else {
      smooth = report.enableSmoothing
      try {
        localStorage.setItem(sceneSize, smooth ? 'pass' : 'fail')
      } catch {}
      $('bench-status').textContent = smooth
        ? 'Бюджет 60 FPS выдержан. Сглаживание стыков включено для этого размера сцены.'
        : 'Бюджет 60 FPS превышен. На сцене используются обычные стыки, вложенный рельеф работает.'
    }
  } catch (error) {
    $('bench-status').textContent = String(error?.message ?? error)
  } finally {
    run = null
    engine.resume()
    controls.forEach((n) => (n.inert = false))
    handleLayer.hidden = false
    $('stop').hidden = true
    setBenchEnabled(gpuReady)
    invalidate()
  }
}
$('run-motion').onclick = () => benchmark('motion')
$('run-many-lights').onclick = () => benchmark('many-lights')
$('run').onclick = () => benchmark('overlap')
$('stop').onclick = () => run?.abort('Замер остановлен')
document.addEventListener('visibilitychange', () => {
  if (document.hidden) run?.abort('Вкладка скрыта')
})
states = defaults()
showKeyAngle()
showKeyPower()
setTheme(theme)
states.forEach((_, i) => apply(i))
select(selected)
if (independentDemo || shadowDemo || (opticsDemo && demo !== 'thin-groove')) $('tab-light').click()
if (ringDemo || demo === 'thin-groove') $('tab-relief').click()
landscape.refresh()
