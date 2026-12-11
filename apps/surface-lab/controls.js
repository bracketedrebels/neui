const $ = (id) => document.getElementById(id)
const num = (key, label, min, max, step, unit = '', unlimited = false) => `<div class="control" data-row="${key}">
 <div class="control-head"><label for="slider-${key}">${label}</label><label class="number"><input data-key="${key}" aria-label="${label}, значение" type="number" step="any" ${
  unlimited ? '' : `min="${min}" max="${max}"`
}><span>${unit}</span></label></div>
 <input id="slider-${key}" data-key="${key}" type="range" min="${min}" max="${max}" step="${step}"></div>`
const choice = (key, label, values) =>
  `<label class="choice" data-row="${key}">${label}<select data-key="${key}">${values
    .map(([id, text]) => `<option value="${id}">${text}</option>`)
    .join('')}</select></label>`
const mini = (key, label) =>
  `<label class="mini">${label}<input aria-label="${label}" type="number" min="0" max="100" step="any" data-key="${key}"></label>`
export function createControls(onChange) {
  $('panel-geometry').innerHTML =
    choice('kind', 'Форма', [
      ['squircle', 'Сквиркл'],
      ['s', 'Своя SVG-фигура (S)'],
    ]) +
    num('w', 'Ширина', 12, 460, 1, 'px') +
    num('h', 'Высота', 12, 460, 1, 'px') +
    num('radius', 'Радиус углов', 0, 230, 'any', 'px') +
    num('border', 'Толщина рамки DOM', 0, 100, 0.5, 'px') +
    '<div class="num-grid">' +
    mini('x', 'Центр X, %') +
    mini('y', 'Центр Y, %') +
    '</div>'
  $('panel-relief').innerHTML =
    choice('support', 'Ткань', [
      ['suspended', 'Натянута'],
      ['backed', 'На подложке'],
    ]) +
    choice('contact', 'Контакт', [
      ['fill', 'Площадь'],
      ['contour', 'Контур'],
    ]) +
    '<label class="toggle" data-row="auto"><input type="checkbox" data-key="auto">Брать ширину контура из рамки DOM</label>' +
    num('thickness', 'Ширина контура', 0, 100, 0.5, 'px') +
    num('e', 'Смещение', -48, 48, 0.5, 'px', true) +
    num('curve', 'Кривизна', -1, 1, 0.01) +
    num('bevel', 'Фаска 45°', 0, 32, 0.5, 'px') +
    '<label class="toggle"><input type="checkbox" data-key="castShadow">Отбрасывает тень</label>' +
    '<label class="toggle"><input type="checkbox" data-key="receiveLight">Принимает свет</label>'
  $('panel-light').innerHTML = [0, 1]
    .map(
      (i) =>
        `<div class="source" role="group" aria-labelledby="source-label-${i}"><div class="source-head"><strong id="source-label-${i}">Источник ${i + 1}</strong>
    <button class="tool enable-source" data-enable="${i}" type="button" aria-label="Включить источник ${i + 1}" hidden>Включить</button>
    <input data-key="color${i}" aria-label="Цвет источника ${i + 1}" type="color"></div>` +
        num('at' + i, 'Начало дуги', 0, 100, 1, '%') +
        num('length' + i, 'Длина дуги', 0, 100, 1, '%') +
        `<label class="mini">Толщина источника, px<input type="number" min="0" step="any"
          data-key="width${i}" placeholder="Авто"></label>` +
        num('power' + i, 'Мощность', 0, 6, 0.05, '', true) +
        '</div>',
    )
    .join('')
  const form = document.querySelector('.inspector')
  const controls = [...form.querySelectorAll('[data-key]')]
  const enableButtons = [...form.querySelectorAll('[data-enable]')]
  for (const button of enableButtons) {
    button.onclick = () => {
      const key = 'power' + button.dataset.enable
      onChange(key, 1)
      $('slider-' + key).focus({ preventScroll: true })
    }
  }
  function refresh(state, typing = null, lightKey = null) {
    for (const button of enableButtons) button.hidden = state['power' + button.dataset.enable] > 0
    for (const input of controls) {
      const k = input.dataset.key
      if (k === 'radius' && !lightKey) input.max = Math.min(state.w, state.h) / 2
      if (input === typing || (lightKey && k !== lightKey)) continue
      if (input.type === 'checkbox') input.checked = state[k]
      else if (k === 'radius') input.value = state.radius
      else input.value = typeof state[k] === 'number' ? Number(state[k].toFixed(2)) : state[k]
    }
    if (lightKey) return
    for (const [row, visible] of [
      ['auto', state.contact === 'contour'],
      ['thickness', state.contact === 'contour' && !state.auto],
      ['radius', state.kind === 'squircle'],
    ]) {
      form.querySelector('[data-row="' + row + '"]').hidden = !visible
    }
  }
  form.addEventListener('input', (event) => {
    const input = event.target,
      k = input.dataset.key
    if (!k) return
    let value = ['number', 'range'].includes(input.type)
      ? input.valueAsNumber
      : input.type === 'checkbox'
      ? input.checked
      : input.value
    if (k.startsWith('width') && input.value === '' && !input.validity.badInput) value = null
    if (typeof value === 'number' && (!Number.isFinite(value) || !input.validity.valid)) return
    if (k.startsWith('power')) value = Math.max(0, value)
    onChange(k, value, input)
  })
  form.addEventListener('focusout', (event) => {
    const el = event.target
    if (el.type === 'number' && (!el.validity.valid || el.value === '')) onChange(null, null, null)
  })
  const tabs = [...form.querySelectorAll('[role=tab]')]
  function showTab(tab) {
    tabs.forEach((b) => {
      const active = b === tab
      b.setAttribute('aria-selected', active)
      b.tabIndex = active ? 0 : -1
      $(b.getAttribute('aria-controls')).hidden = !active
    })
  }
  for (const [i, b] of tabs.entries()) {
    b.onclick = () => showTab(b)
    b.onkeydown = (e) => {
      const idx = { ArrowRight: (i + 1) % 3, ArrowLeft: (i + 2) % 3, Home: 0, End: 2 }[e.key]
      if (idx !== undefined) {
        e.preventDefault()
        showTab(tabs[idx])
        tabs[idx].focus()
      }
    }
  }
  showTab(tabs[0])
  return refresh
}
