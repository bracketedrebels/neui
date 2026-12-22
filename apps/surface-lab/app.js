import { taper } from '../../packages/landscape/src/profile.js'
import { config } from 'virtual:landscape'
import { token } from '../../packages/landscape/src/policy.mjs'
import { mount } from '../../packages/landscape/src/engine.js'
import { stats, compare, tick } from './compare.js'
import css from './style.css?raw'
import licenses from '../../packages/landscape/NOTICE.txt?raw'
const $ = (id) => document.getElementById(id)
$('lic').textContent = licenses
$('config').textContent = css.split(':where(')[0] + '\n' + JSON.stringify(config, null, 2)
const root = $('scene'),
  prefix = config.marker
for (const e of root.querySelectorAll('[class]'))
  for (const k of [...e.classList])
    if (k === 'tw:ls' || k.startsWith('tw:ls-')) e.classList.replace(k, k.replace('tw:ls', prefix))
let mode = 'shape',
  els = [],
  last,
  engine,
  bench = false,
  records = [],
  cssText = ''
const text = (name, v) => {
  if ($(name).textContent !== v) $(name).textContent = v
}
for (let i = 0; i < 48; i++) {
  const e = document.createElement('div')
  e.className = prefix
  const j = i % 8
  e.style.top = ((Math.floor(i / 8) + 0.5) * 100) / 6 + '%'
  e.style.left = 'calc(' + (Math.floor(j / 2) + 0.5) * 25 + '% + ' + (j % 2 ? 1 : -1) + ' * var(--gap) * 6.25%)'
  $('many').append(e)
}
function report(v) {
  last = v
  if (bench && $('react').dataset.live) return
  if (v.error) {
    text('stats', v.error)
    return
  }
  const { snapshot, boxes, solve, ms, fallback, threads } = v
  text(
    'stats',
    v.renderer +
      '  ·  опор ' +
      snapshot.length +
      ' / зон ' +
      boxes +
      ' / потоков ' +
      threads +
      '  ·  ' +
      (v.reused ? 'поле из кэша' : 'решатель ' + solve.toFixed(1) + ' мс') +
      '  ·  всего ' +
      ms.toFixed(1) +
      ' мс' +
      (fallback ? ' · полное поле' : ''),
  )
  const e = els[0],
    g = snapshot.find((a) => a.el === e)?.g
  cssText =
    '#scene {\n  ' +
    root.style.cssText.split('; ').join(';\n  ') +
    '\n}\n' +
    (mode === 'many' ? '#many > div' : ['path', 'stroke'].includes(mode) ? '#' + mode + ' path' : '#' + mode) +
    ' {\n  ' +
    [...e.style]
      .filter((k) => !['top', 'left'].includes(k))
      .map((k) => k + ': ' + e.style.getPropertyValue(k) + ';')
      .join('\n  ') +
    '\n}'
  const elevation = getComputedStyle(e).getPropertyValue('--ls-elevation').trim()
  cssText =
    '/* class="' +
    e.getAttribute('class') +
    '" */\n' +
    (elevation ? '/* --ls-elevation: ' + elevation + ' (computed) */\n' : '') +
    cssText
  if (mode === 'many')
    cssText +=
      '\n/* Первая пара */\n#many > :first-child { left: ' +
      e.style.left +
      '; }\n#many > :nth-child(2) { left: ' +
      els[1].style.left +
      '; }'
  if (mode === 'mix')
    cssText =
      cssText.replace('#mix {', '#mix :is(div,span,path) {') +
      '\n#mix span { --ls-source: text; }\n#mix div { left: calc(50% - var(--gap) * 34%); }\n#mix svg { left: calc(50% + var(--gap) * 34%); }'
  if ($('ends')) {
    const block = $('ends')
    const current = snapshot.filter(({ el }) => els.includes(el))
    const preview = current.find(({ g }) => !g.closed)?.g ?? g
    renderEnds(block, preview)
  }
  text('code', cssText)
  text(
    'resolved',
    g
      ? g.kind +
          '  ·  ширина ' +
          g.width +
          ' px ← ' +
          g.from +
          '  ·  высота ' +
          g.z.toFixed(2) +
          '  ·  длина ' +
          Math.round(g.L) +
          ' px  ·  сход ' +
          (g.whole ? 'path' : 'stroke')
      : 'Контакт и лампа отключены',
  )
}
function renderEnds(block, g) {
  const active = g && !g.closed
  block.querySelector('svg').style.display = active ? 'block' : 'none'
  for (const input of block.querySelectorAll('input,select')) input.disabled = !active
  if (active) {
    const paths = g.whole ? [{ start: 0, end: g.L, left: true, right: true }] : g.paths
    let peak = 0
    const d = paths.map((p) => {
      const values = [p.start, (p.start + p.end) / 2, p.end]
      for (let i = 1; i < 40; i++) {
        const v = (i / 40) * Math.min(g.end, p.end - p.start)
        if (p.left) values.push(p.start + v)
        if (p.right) values.push(p.end - v)
      }
      const points = values
        .sort((a, b) => a - b)
        .map((s) => {
          const f = taper(g, s, p)
          peak = Math.max(peak, f)
          return ((s * 300) / g.L).toFixed(2) + ' ' + (24 - 20 * Math.sign(g.z) * f).toFixed(2)
        })
      return 'M' + (p.start * 300) / g.L + ' 24 L' + points.join(' L') + ' L' + (p.end * 300) / g.L + ' 24'
    })
    block.querySelector('path').setAttribute('d', d.join(' '))
    block.querySelector('small:last-child').textContent =
      'Пик ' +
      (g.z * peak).toFixed(2) +
      ' · ' +
      (!g.end ? 'без схода' : g.shape === 0 ? 'линейно' : g.shape > 0 ? 'быстрый подъём' : 'плавное начало')
  } else
    block.querySelector('small:last-child').textContent = !g
      ? 'Опора отключена'
      : mode === 'text'
        ? 'Контуры замкнуты. Выберите skeleton.'
        : 'У замкнутого контура нет свободных концов.'
}
function set(k, v) {
  for (const e of els) e.style.setProperty(k, v)
}
function slider(title, min, max, step, value, unit, fn, parent = $('tools')) {
  const label = document.createElement('label')
  label.innerHTML =
    '<span class="row"><span>' +
    title +
    '</span><output></output></span><input type="range" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    value +
    '">'
  const input = label.querySelector('input')
  input.oninput = () => {
    label.querySelector('output').textContent = input.value + unit
    fn(input.value)
  }
  parent.append(label)
  input.oninput()
  return input
}
function sunControls() {
  const panel = $('sunControls')
  const show = (x) => {
    const dir = $('direction')
    dir.style.setProperty('--azimuth', x + 'deg')
    dir.textContent = [
      'сверху',
      'справа сверху',
      'справа',
      'справа снизу',
      'снизу',
      'слева снизу',
      'слева',
      'слева сверху',
    ][((Math.round(x / 45) % 8) + 8) % 8]
  }
  for (const [k, title, max, step, v, unit] of [
    ['sun-angle', 'Угол', 360, 1, 315, '°'],
    ['sun', 'Сила', 3, 0.05, 1.35, ''],
  ]) {
    const angle = k === 'sun-angle'
    if (k in config.fixed) {
      if (angle) show(parseFloat(config.fixed[k]))
      continue
    }
    const scale = config.scales[k]
    const update = (x) => {
      if (angle) show(parseFloat(x))
      root.style.setProperty('--ls-' + k, scale ? token(x) : x + (angle ? 'deg' : ''))
    }
    if (scale) {
      const label = document.createElement('label'),
        select = document.createElement('select')
      for (const value of scale) select.add(new Option(value, value))
      label.append(title + ' ', select)
      panel.append(label)
      select.onchange = () => update(select.value)
      select.onchange()
    } else {
      slider(title, 0, max, step, v, unit, update, panel).dataset.prop = '--ls-' + k
    }
  }
}
sunControls()
let gap
const loopPath = $('path').firstElementChild.getAttribute('d')
const splitPath = 'M22 116 C58 46 95 46 131 116 M151 116 C184 46 217 46 250 116 M270 116 C306 46 342 46 378 116'
function select(k) {
  mode = k
  root.dataset.fixture = k
  for (const b of $('tabs').children) {
    $(b.value).toggleAttribute('hidden', b.value !== k)
    b.classList.toggle('selected', b.value === k)
  }
  els =
    k === 'mix'
      ? [...$('mix').querySelectorAll('div,span,path')]
      : k === 'many'
        ? [...$('many').children]
        : [['path', 'stroke'].includes(k) ? $(k).firstElementChild : $(k)]
  $('tools').replaceChildren()
  $('enabled').checked = true
  set('--ls-enabled', 'on')
  set('--ls-source', k === 'text' ? 'text' : '')
  if (k === 'shape') {
    slider('Рамка', 0, 18, 1, 5, 'px', (x) => set('border-width', x + 'px'))
    slider('Радиус', 0, 100, 1, 42, 'px', (x) => set('border-radius', x + 'px'))
  }
  if (k === 'path') {
    const label = document.createElement('label')
    label.innerHTML =
      'SVG-путь<select id="fixturePath"><option value="split">Три открытых штриха</option><option value="loop">Замкнутая восьмёрка</option></select>'
    const select = label.lastElementChild
    select.onchange = () => els[0].setAttribute('d', select.value === 'split' ? splitPath : loopPath)
    select.onchange()
    $('tools').append(label)
  }
  if (k === 'path' || k === 'stroke')
    slider('SVG stroke', 0, 16, 1, k === 'stroke' ? 9 : 5, 'px', (x) => set('stroke-width', x + 'px'))
  if (k === 'text') {
    const l = document.createElement('label')
    l.innerHTML =
      'Текст<input type="text" maxlength="24"><select aria-label="Метод"><option>surface</option><option>skeleton</option></select>'
    const input = l.querySelector('input'),
      s = l.querySelector('select')
    input.value = $('text').textContent
    s.value = 'skeleton'
    input.oninput = () => text('text', input.value)
    s.onchange = () => set('--ls-text-method', s.value)
    s.onchange()
    $('tools').append(l)
  }
  if (k === 'mix') els[1].style.setProperty('--ls-source', 'text')
  if (k === 'many' || k === 'mix')
    gap = slider('Расстояние', 0.1, 1, 0.01, 1, '', (x) => root.style.setProperty('--gap', x))
  {
    const block = document.createElement('div')
    block.id = 'ends'
    block.innerHTML =
      '<b>Сход концов</b><div class="grid-controls"></div><svg viewBox="0 0 300 48" aria-label="Продольный профиль"><line x1="0" x2="300" y1="24" y2="24" stroke="#7090a2" stroke-dasharray="3 4"/><path fill="#8fe5ce24" stroke="#8fe5ce" stroke-width="1.5"/></svg><small></small>'
    $('tools').append(block)
    if ('end-scope' in config.fixed) {
      const locked = document.createElement('small')
      locked.dataset.fixed = ''
      locked.textContent = 'Tailwind · ' + config.fixed['end-scope'] + ' · режим зафиксирован'
      block.querySelector('b').after(locked)
    } else {
      const scope = document.createElement('select')
      scope.setAttribute('aria-label', 'Область схода')
      for (const value of ['stroke', 'path'])
        scope.add(new Option(value === 'stroke' ? 'Свободные концы штрихов' : 'Весь путь', value))
      scope.dataset.prop = '--ls-end-scope'
      scope.value = k === 'text' ? 'stroke' : 'path'
      scope.onchange = () => set('--ls-end-scope', scope.value)
      block.querySelector('b').after(scope)
      scope.onchange()
    }
    for (const [prop, title, min, max, step, v, unit] of [
      [
        'end',
        'Длина',
        0,
        k === 'text' ? 48 : 400,
        k === 'text' ? 0.5 : 1,
        k === 'stroke' ? 120 : k === 'path' ? 54 : k === 'text' ? 4 : 0,
        'px',
      ],
      ['shape', 'Форма', -3, 3, 0.25, k === 'text' ? 0.5 : 0, ''],
    ]) {
      if (prop in config.fixed) continue
      const scale = config.scales[prop]
      if (scale) {
        const picker = document.createElement('select')
        for (const entry of scale) picker.add(new Option(title + ' ' + entry, entry))
        block.querySelector('div').append(picker)
        picker.onchange = () => set('--ls-' + prop, token(picker.value))
        picker.onchange()
      } else
        slider(
          title,
          min,
          max,
          step,
          v,
          unit,
          (x) => set('--ls-' + prop, x + unit),
          block.querySelector('div'),
        ).dataset.prop = '--ls-' + prop
    }
  }
  const w = slider('Ширина', 0, 20, 0.5, k === 'text' ? 4.5 : 0, 'px', (x) => set('--ls-width', +x ? x + 'px' : ''))
  const label = w.parentNode.querySelector('output'),
    change = w.oninput
  w.oninput = () => {
    change()
    if (+w.value === 0) label.textContent = 'auto'
  }
  w.oninput()
  slider('Bevel · фаска', 0, 8, 0.1, k === 'text' ? 0 : 1.5, 'px', (x) => set('--ls-bevel', x + 'px')).dataset.prop =
    '--ls-bevel'
  slider('Чёткость края', 0, 160, 1, k === 'text' ? 0 : 100, '%', (x) => set('--ls-edge', x + '%')).dataset.prop =
    '--ls-edge'
  const group = (title, opened) => {
    const d = document.createElement('details')
    d.innerHTML = '<summary>' + title + '</summary><div class="grid-controls"></div>'
    d.open = opened
    $('tools').append(d)
    return d.lastElementChild
  }
  for (const n of [1, 2]) {
    const panel = group('Лампа ' + n + (n === 1 ? '　/　янтарь' : '　/　бирюза'), n === 1)
    const key = '--ls-lamp-' + n + '-'
    const c = document.createElement('label')
    c.className = 'row'
    c.innerHTML = 'Цвет<input type="color" value="' + (n === 1 ? '#ffbf74' : '#5ee6ff') + '">'
    panel.append(c)
    c.lastElementChild.oninput = () => set(key + 'color', c.lastElementChild.value)
    c.lastElementChild.oninput()
    for (const [prop, title, min, max, step, v, unit] of [
      [
        'power',
        'Мощность',
        0,
        4,
        0.05,
        k === 'many' ? 0 : n === 1 ? (k === 'stroke' ? 0.6 : k === 'text' ? 3.35 : 1.15) : 0,
        '',
      ],
      ['r', 'Радиус света', 3, 180, 1, k === 'text' ? 70 : k === 'mix' ? 38 : 60, 'px'],
      ['at', 'Старт дуги', 0, 100, 1, ['text', 'stroke', 'path'].includes(k) ? 0 : n === 1 ? 6 : 56, '%'],
      ['len', 'Длина дуги', 0, 100, 1, ['text', 'stroke', 'path'].includes(k) ? 100 : 30, '%'],
      ['w', 'Толщина нити', 0.25, 10, 0.25, 1, 'px'],
      ['offset', 'Сдвиг', -12, 12, 0.5, k === 'text' && n === 1 ? -2 : 0, 'px'],
      ['in', 'Поток слева', 0, 100, 1, n === 1 ? 100 : 25, '%'],
      ['out', 'Поток справа', 0, 100, 1, n === 1 ? 25 : 100, '%'],
      ['soft', 'Переход сторон', 1, 100, 1, 24, '%'],
    ]) {
      const input = slider(title, min, max, step, v, unit, (x) => set(key + prop, x + unit), panel)
      input.dataset.prop = key + prop
      if (prop === 'power') {
        const tag = document.createElement('small')
        panel.parentNode.firstChild.append(tag)
        const change = input.oninput
        input.oninput = () => {
          change()
          tag.textContent = +input.value ? input.value : 'выкл.'
        }
        input.oninput()
      }
    }
  }
  const scene = group('Свет и мембрана', false)
  for (const [prop, title, min, max, step, v] of [
    ['direct', 'Прямой свет', 0, 2, 0.05, k === 'text' ? 0.35 : 0.85],
    ['bounce', 'Отражённый свет', 0, 5, 0.1, k === 'text' ? 0.6 : 1.5],
    ['blur', 'Размытие', 0, 1.25, 0.05, 1],
    ['spec', 'Блик', 0, 3, 0.05, 0.8],
    ['lift', 'Подъём ламп', 0.5, 12, 0.5, 3],
    ['sag', 'Провисание', 0, 40, 0.5, ['many', 'mix'].includes(k) ? 40 : 10],
  ]) {
    const el = slider(title, min, max, step, v, '', (x) => root.style.setProperty('--ls-' + prop, x), scene)
    el.dataset.prop = '--ls-' + prop
  }
  $('levels').replaceChildren()
  $('scale').hidden = !config.scales.elevation
  for (const n of config.scales.elevation || []) {
    const b = document.createElement('button')
    b.textContent = n
    b.onclick = () => {
      for (const a of $('levels').children) a.classList.toggle('selected', a === b)
      for (const el of els) {
        for (const v of config.scales.elevation) el.classList.remove(prefix + '-elevation-' + token(v))
        el.classList.add(prefix + '-elevation-' + token(n))
      }
    }
    $('levels').append(b)
    if (n === (k === 'text' && config.scales.elevation.includes('-4') ? '-4' : '3')) b.click()
  }
  engine?.invalidate()
}
$('tabs').onclick = (e) => {
  if (e.target.value) select(e.target.value)
}
$('debug').onchange = (e) => (engine.debug = e.target.checked)
$('enabled').onchange = (e) => set('--ls-enabled', e.target.checked ? 'on' : 'off')
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(cssText)
    text('copy', 'Скопировано')
  } catch {
    window.getSelection().selectAllChildren($('code'))
  }
  setTimeout(() => text('copy', 'Копировать CSS'), 1000)
}
function progress(s) {
  text('progress', s)
}
async function sample(x) {
  const start = performance.now()
  gap.value = x
  gap.oninput()
  engine.invalidate()
  while (!last || last.stamp < start) {
    await tick()
    if (last?.error || performance.now() - start > 15000) throw Error(last?.error || 'Timeout')
  }
  const { boxes, solve, ms, fallback, threads } = last
  if (last.snapshot.length !== (mode === 'many' ? 48 : 3)) throw Error('Не все опоры активны')
  return { boxes, solve, ms, fallback, threads, css: cssText, gap: +gap.value }
}
async function benchRun(type) {
  if (bench) return
  bench = true
  records = []
  text('results', '')
  const controls = [...document.querySelectorAll('button,input,select')]
  controls.forEach((e) => (e.disabled = true))
  try {
    if (type === 'React') {
      text(
        'code',
        '/* 1 000 DOM-узлов · оба сценария */\n.' +
          prefix.replace(':', '\\:') +
          ' { --ls-width: 1px … 5px; border-radius: 0 … 6px; }',
      )
      $('react').dataset.live = '1'
      records = await compare((msg, width) => {
        progress(msg)
        text(
          'code',
          '/* ' + msg + ' · 1 000 узлов */\n.' + prefix.replace(':', '\\:') + ' { --ls-width: ' + width + '; }',
        )
        text('resolved', 'Изменяем ширину и радиус для всех узлов')
      })
    } else {
      select(type === 'combo' ? 'mix' : 'many')
      $('tools').inert = $('scale').inert = true
      for (const full of [false, true, true, false]) {
        engine.full = full
        const name = full ? 'Общее поле' : 'Зоны'
        for (let i = -4; i < 30; i++) {
          progress(name + '　' + (i + 5) + ' / 34')
          const row = await sample(0.55 + 0.45 * Math.cos((Math.PI * 2 * Math.max(0, i)) / 29))
          if (i >= 0) records.push({ mode: name, ...row })
        }
      }
    }
    const desc = [...new Set(records.map((r) => r.mode))].map((k) => {
      const data = records.filter((r) => r.mode === k)
      return (
        k +
        '  ·  ' +
        stats(data.map((r) => r.ms)) +
        '  ·  n=' +
        data.length +
        (type === 'React'
          ? ''
          : '  ·  зон ' + Math.min(...data.map((r) => r.boxes)) + '–' + Math.max(...data.map((r) => r.boxes)))
      )
    })
    text(
      'results',
      desc.join('\n') +
        '\n' +
        (type === 'React'
          ? 'React commit + чтение стилей и размеров. Без солвера.'
          : 'От чтения DOM до команд рисования. Без ожидания вывода.'),
    )
    progress('Готово')
  } catch (e) {
    progress(e.message)
    console.error(e)
  } finally {
    delete $('react').dataset.live
    bench = false
    controls.forEach((e) => (e.disabled = false))
    $('csv').disabled = !records.length
    $('tools').inert = $('scale').inert = false
    engine.full = false
  }
}
$('combo').onclick = () => benchRun('combo')
$('merge').onclick = () => benchRun('merge')
$('react').onclick = () => benchRun('React')
$('csv').onclick = () => {
  const a = document.createElement('a')
  a.download = 'landscape.json'
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ config, records })], { type: 'application/json' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
select('stroke')
// The lab draws dashed solver bounds on the same canvas after rendering.
$(config.canvasId).getContext('2d')
engine = mount(root, report)
