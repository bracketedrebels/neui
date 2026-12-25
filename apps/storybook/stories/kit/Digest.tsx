import { useEffect, useRef, useState } from 'react'
import { fromEvent, merge } from 'rxjs'
import { mountLandscape } from '@neui-tools/landscape'
import type { FrameContext, LandscapePlugin } from '@neui-tools/landscape'
import { mountKit, scrollTimeline, stickyRidges } from '@neui-tools/kit/dom'
import { calendarDraft } from '@neui-tools/kit'
import type { CalendarRangeDraft, Option } from '@neui-tools/kit'
import { measureForm } from './performance.js'
import { pinMaterial } from './presentation.js'
import { Icon, Pill, Reveal } from './primitives.js'
import { CalendarField, CalendarRangeField } from './calendar/fields.js'
import { ChoicePicker, OptionRow, RadioField } from './choice/picker.js'
import { EmailField, NumberField, SequenceField, TagField, TextField } from './entry/index.js'
import type { SequenceStep } from './entry/index.js'
import '@fontsource/ubuntu/cyrillic-400.css'
import '@fontsource/ubuntu/cyrillic-500.css'
import '@fontsource/ubuntu/latin-400.css'
import '@fontsource/ubuntu/latin-500.css'
import '@neui-tools/kit/styles.css'
import './digest.css'

/** Interactive local example. Values stay in the mounted form. */
export function Digest() {
  const { root, canvas, upper, lower, meter } = useScene()
  const [dark, setDark] = useState(true)
  const [active, setActive] = useState('catalog')
  const [selected, setSelected] = useState(['0-0', '1-1'])
  const [primary, setPrimary] = useState(['0-0'])
  const [tags, setTags] = useState(['релиз', 'дизайн'])
  const [draft, setDraft] = useState('')
  const [delivery, setDelivery] = useState(['email', 'inbox'])
  const [address, setAddress] = useState({ value: '', applied: '' })
  const [steps, setSteps] = useState<SequenceStep[]>([{ id: 'a', value: 'inbox' }, { id: 'b', value: 'email' }])
  const [interval, setIntervalValue] = useState({ draft: '15', applied: 15 })
  const [frequency, setFrequency] = useState('week')
  const [date, setDate] = useState(() => calendarDraft('2026-12-28'))
  const [period, setPeriod] = useState<CalendarRangeDraft>({ start: {}, end: {} })
  const [format, setFormat] = useState('brief')
  const [empty, setEmpty] = useState('skip')
  const [subject, setSubject] = useState('Новости проектов за неделю')
  const [intro, setIntro] = useState('Доброе утро, команда!\nВот что изменилось за последние семь дней.')

  useEffect(() => {
    const host = root.current!
    const sections = Array.from(host.querySelectorAll('.digest-section'))
    const observe = () => {
      const current = sections.filter(node => node.getBoundingClientRect().top <= innerHeight / 3).at(-1)
      setActive(current?.id ?? 'catalog')
    }
    observe()
    window.addEventListener('scroll', observe, { passive: true })
    return () => {
      window.removeEventListener('scroll', observe)
    }
  }, [])

  return <><main className="neui-surface digest" ref={root} lang="ru" data-theme={dark ? 'dark' : 'light'}>
    <div className="digest-layout">
      <aside className="digest-nav">
        <div className="digest-top">
          <div className="digest-logo">
            <svg width="35" height="26" viewBox="0 0 35 26" fill="none" stroke="currentColor" strokeWidth="2.4"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 21 12 4l10 17M13 21 23 4l10 17" />
            </svg>
            NeUI
          </div>
          <Pill.Action aria-label={dark ? 'Светлая тема' : 'Тёмная тема'} onClick={() => setDark(!dark)}>
            <Icon name="sun" to="moon" active={!dark} />
          </Pill.Action>
        </div>
        <h1>Настройки сводки</h1>
        <nav aria-label="Разделы настроек">
          {sections.map(([key, title, icon]) => <a key={key} href={'#' + key}
            aria-current={active === key ? 'location' : undefined}><Icon name={icon} />{title}</a>)}
        </nav>
      </aside>

      <form className="digest-form" onSubmit={event => event.preventDefault()}>
        <section className="digest-section" id="catalog">
          <h2>Проекты</h2>
          <ChoicePicker id="projects" name="projects" label="Проекты в сводке" multiple options={projects}
            selected={selected} emptyLabel="Выбрать проекты" searchLabel="Поиск проектов" onChange={values => {
              if (primary.length && !values.includes(primary[0])) setPrimary([])
              setSelected(values)
            }} />
          <ChoicePicker id="priority" name="firstProject" label="Первым в сводке" options={projects}
            selected={primary} emptyLabel="Выбрать первый проект" searchLabel="Поиск первого проекта" clearable
            onChange={values => {
              setPrimary(values)
              if (values.length) setSelected([values[0], ...selected.filter(key => key !== values[0])])
            }} />
          <TagField id="tags" name="tags" label="Теги сводки" tags={tags} draft={draft}
            onChange={(next, text) => { setTags(next); setDraft(text) }} />
        </section>

        <section className="digest-section" id="schedule">
          <h2>Расписание</h2>
          <RadioField name="frequency" label="Как часто присылать сводку?" options={frequencies}
            value={frequency} onChange={setFrequency} />
          <CalendarField id="date" name="date" label="Дата первой сводки" draft={date} onChange={setDate} />
          <CalendarRangeField id="period" name="period" label="Период событий" draft={period} onChange={setPeriod} />
        </section>

        <section className="digest-section" id="delivery">
          <h2>Доставка</h2>
          <ChoicePicker id="channels" name="channels" label="Куда доставлять сводку?" options={channels}
            selected={delivery} multiple emptyLabel="Доставка выключена" onChange={setDelivery} />
          <Reveal open={delivery.includes('email')}>
            <EmailField name="email" {...address} onChange={(value, applied) => setAddress({ value, applied })} />
          </Reveal>
          <SequenceField id="sequence" name="steps" label="Порядок повторной доставки" steps={steps} options={channels}
            description="При сбое пробуем каналы по очереди. Один канал можно повторить." onChange={setSteps} />
          <NumberField id="interval" name="interval" label="Интервал между попытками" {...interval} min={5} max={60}
            step={5} unit="мин" onChange={(draft, applied) => setIntervalValue({ draft, applied })} />
        </section>
        <section className="digest-section" id="content">
          <h2>Содержание</h2>
          <RadioField name="format" label="В каком формате?" options={formats} value={format} onChange={setFormat} />
          <RadioField name="empty" label="Если событий нет" options={policies} value={empty} onChange={setEmpty} />
          <TextField name="subject" label="Тема сводки" value={subject} onChange={setSubject} limit={120} icon="pencil" />
          <TextField name="intro" label="Вступительный текст" value={intro} onChange={setIntro} limit={300} />
          <TextField name="author" label="Имя отправителя" value="Команда NeUI" readOnly icon="person"
            description="Имя задано в профиле отправителя." />
        </section>
      </form>
    </div>
  </main>
  {new URLSearchParams(location.search).get('perf') === '1' &&
    <div className="digest-perf" aria-hidden="true" ref={meter} />}
  <canvas className="digest-material" ref={canvas} aria-hidden="true" />
  <div className="digest-cap" ref={upper} aria-hidden="true" hidden><div><canvas /></div></div>
  <div className="digest-cap digest-lower" ref={lower} aria-hidden="true" hidden><div><canvas /></div></div></>
}

/** All 144 choices are direct children, with no sticky controls or virtual spacers. */
export function Bare() {
  const { root, canvas } = useScene()
  const [selected, setSelected] = useState(['0-0', '1-1'])
  const toggle = (id: string) => setSelected(keys => keys.includes(id) ? keys.filter(k => k !== id) : [...keys, id])
  return <><main className="neui-surface digest" ref={root} lang="ru" data-theme="dark">
    <div className="digest-projects">
      <h1 id="project-title">Проекты в сводке</h1>
      <section className="neui-ridge" aria-labelledby="project-title">
        {projects.map(option => <OptionRow key={option[0]} option={option} multiple
          selected={selected.includes(option[0])} onChoose={toggle} />)}
      </section>
    </div>
  </main>
  <canvas className="digest-material" ref={canvas} aria-hidden="true" /></>
}

/** One constrained contour around native sticky controls. */
export function StickyProjects() {
  const { root, canvas } = useScene(true)
  const [selected, setSelected] = useState(['0-0', '1-1'])
  const [query, search] = useState('')
  const filtered = projects.filter(([, title]) => title.toLowerCase().includes(query.trim().toLowerCase()))
  const toggle = (id: string) => setSelected(keys => keys.includes(id) ? keys.filter(k => k !== id) : [...keys, id])
  return <><main className="neui-surface digest" ref={root} lang="ru" data-theme="dark">
    <div className="digest-projects digest-experiment">
      <h1>Сводка</h1>
      <section className="neui-ridge digest-sticky" aria-labelledby="sticky-title">
        <header>
          <label className="neui-caption" id="sticky-title" htmlFor="sticky-search">Проекты в сводке</label>
          <input className="neui-focus-trackable" id="sticky-search" type="search" value={query} placeholder="Поиск проектов"
            onChange={event => search(event.currentTarget.value)} />
        </header>
        {filtered.map(option => <OptionRow key={option[0]} option={option} multiple
          selected={selected.includes(option[0])} onChoose={toggle} />)}
        {!filtered.length && <p>Проектов не найдено</p>}
        <footer>
          <button type="button" className="neui-pill neui-focus-trackable" disabled={!selected.length}
            onClick={() => setSelected([])}>Сбросить</button>
          <output>Выбрано {selected.length} из {projects.length}</output>
        </footer>
      </section>
    </div>
  </main>
  <canvas className="digest-material" ref={canvas} aria-hidden="true" /></>
}

function useScene(sticky = false) {
  const root = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const meter = useRef<HTMLDivElement>(null)
  const upper = useRef<HTMLDivElement>(null)
  const lower = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const host = root.current!
    const unbind = mountKit(host.ownerDocument)
    const mode = new URLSearchParams(location.search).get('timeline')
    const nativeScroll = mode !== 'fixed' && mode !== 'bare'
    const binding = sticky || mode === 'off' ? null : scrollTimeline(host, nativeScroll ? 'document' : 'fixed')
    const layer = canvas.current!
    layer.classList.toggle('digest-bleed', !!binding?.beforeMeasure && mode !== 'bare')
    layer.classList.toggle('digest-document', !!binding?.beforeMeasure && nativeScroll)
    const framed = (mode === 'frame' || mode === 'edges') && !!binding?.beforeMeasure
    const sync = (framed || mode === 'sync' || mode === 'top') && !!binding?.beforeMeasure
    const viewport = bindViewport(host, lower.current, sync, framed)
    const plugins = [stickyRidges(host)]
    if (framed) plugins.unshift(viewport.plugin)
    const caps = [upper.current, lower.current]
    const strategy = framed ? mode : sync || mode === 'direct' ? 'direct' : mode === 'single' ? 'single' : 'double'
    const presentation = pinMaterial(host, caps, strategy)
    if (binding?.beforeMeasure) plugins.push(binding, presentation)
    if (sync && !framed) plugins.push(viewport.plugin)
    const probe = meter.current ? measureForm(host, meter.current, mode ?? 'double') : undefined
    const scene = mountLandscape(host, { canvas: layer, plugins, onFrame: probe?.onFrame })
    if (sync) viewport.listen(scene.invalidate)
    const release = sync && mode === 'top' ? anchorFooters(host) : undefined
    return () => {
      probe?.dispose()
      scene.dispose()
      release?.()
      viewport.abort()
      presentation.dispose()
      binding?.dispose()
      layer.style.removeProperty('clip-path')
      for (const cap of caps) if (cap) cap.hidden = true
      layer.classList.remove('digest-bleed', 'digest-document', 'digest-pinned')
      unbind()
    }
  }, [sticky])
  return { root, canvas, upper, lower, meter }
}

// The two catalogues keep their footers mounted even when collapsed.
function anchorFooters(host: HTMLElement) {
  const fields = host.querySelectorAll<HTMLElement>(':is(#projects, #priority)')
  const observer = new ResizeObserver(entries => {
    for (const entry of entries) {
      const field = entry.target.parentElement
      const height = entry.borderBoxSize[0]?.blockSize
      if (field && height) field.style.setProperty('--digest-footer-height', height + 'px')
      field?.classList.toggle('digest-top-anchor', !!height)
    }
  })
  for (const field of fields) {
    const footer = field.querySelector(':scope > footer')
    if (footer) observer.observe(footer, { box: 'border-box' })
  }
  return () => {
    observer.disconnect()
    for (const field of fields) {
      field.classList.remove('digest-top-anchor')
      field.style.removeProperty('--digest-footer-height')
    }
  }
}

// Read every footer before writing any offsets. A conditional footer may
// appear, wrap or disappear between frames without a viewport resize.
function measureFooters(host: HTMLElement) {
  const fields = host.querySelectorAll<HTMLElement>(
    '.neui-ridge.ls-sticky:has(> header + fieldset + footer), .digest-top-anchor',
  )
  const sizes = Array.from(fields, field =>
    field.querySelector(':scope > header + fieldset + footer')?.getBoundingClientRect().height ?? 0)
  fields.forEach((field, index) => {
    const height = sizes[index]
    const value = height ? height + 'px' : ''
    if (field.style.getPropertyValue('--digest-footer-height') === value) return
    field.style.setProperty('--digest-footer-height', value)
    field.classList.toggle('digest-top-anchor', !!height)
  })
}

// A toolbar or on-screen keyboard can change the visible area without
// resizing the layout viewport used by native position: sticky.
function bindViewport(host: HTMLElement, cap: HTMLElement | null, sync: boolean, framed: boolean) {
  const lower = sync ? null : cap
  const controller = new AbortController()
  const visual = window.visualViewport
  const samples = new WeakMap<FrameContext, { top: number, bottom: number }>()
  let latest = { top: 0, bottom: 0, layout: 0, client: 0 }
  let painted: { top: number, bottom: number } | undefined
  let invalidate: (() => void) | undefined
  const update = () => {
    const top = visual?.offsetTop ?? 0
    const bottom = top + (visual?.height ?? innerHeight)
    const layout = innerHeight
    const client = document.documentElement.clientHeight
    if (top === latest.top && bottom === latest.bottom && layout === latest.layout && client === latest.client) return
    latest = { top, bottom, layout, client }
    const put = (key: string, value: number) => {
      const px = value + 'px'
      if (host.style.getPropertyValue(key) === px) return
      host.style.setProperty(key, px)
      if (key !== '--digest-top') lower?.style.setProperty(key, px)
    }
    const end = bottom + 'px'
    if (lower && lower.style.getPropertyValue('--digest-visible-end') !== end) {
      lower.style.setProperty('--digest-visible-end', end)
    }
    put('--digest-top', Math.max(0, top))
    put('--digest-bottom', Math.max(0, client - bottom))
    // The toolbar can expose more pixels before innerHeight catches up.
    // Preserve the signed difference so the frame reaches the same edge.
    put('--digest-frame-bottom', sync ? layout - bottom : Math.max(0, layout - bottom))
    if (!framed) invalidate?.()
  }
  const options = { signal: controller.signal, passive: true }
  if (!framed) {
    visual?.addEventListener('resize', update, options)
    visual?.addEventListener('scroll', update, options)
    window.addEventListener('resize', update, options)
  }
  update()
  // Measure the contour against the new viewport. Native controls keep the
  // previous coordinates until that exact submission replaces the bitmap.
  const plugin: LandscapePlugin = {
    beforeMeasure(frame) {
      if (framed) {
        update()
        measureFooters(host)
      }
      samples.set(frame, latest)
    },
    afterRender({ frame }) {
      const sample = samples.get(frame)
      if (!sample || sample === painted) return
      if (painted?.bottom !== sample.bottom) host.style.setProperty('--digest-painted-end', sample.bottom + 'px')
      if (painted?.top !== sample.top) host.style.setProperty('--digest-painted-top', sample.top + 'px')
      painted = sample
    },
  }
  return {
    plugin,
    listen(refresh: () => void) {
      // Landscape already invalidates on captured scroll (including nested
      // scrollers), window resize and canvas resize. Add only missing signals.
      if (framed && visual) {
        const subscription = merge(
          fromEvent(visual, 'resize'),
          fromEvent(visual, 'scroll'),
        ).subscribe(() => refresh())
        controller.signal.addEventListener('abort', () => subscription.unsubscribe())
      }
      invalidate = refresh
      host.classList.add('digest-sync')
    },
    abort() {
      controller.abort()
      if (framed) {
        for (const field of host.querySelectorAll<HTMLElement>('.digest-top-anchor')) {
          field.classList.remove('digest-top-anchor')
          field.style.removeProperty('--digest-footer-height')
        }
      }
      host.classList.remove('digest-sync')
      host.style.removeProperty('--digest-painted-end')
      host.style.removeProperty('--digest-painted-top')
    },
  }
}

const sections = [
  ['catalog', 'Проекты', 'list'], ['schedule', 'Расписание', 'calendar'],
  ['delivery', 'Доставка', 'mail'], ['content', 'Содержание', 'text'],
]
const teams = ['Атлас', 'Орбита', 'Север', 'Вектор', 'Пульс', 'Сигнал', 'Маяк', 'Спектр', 'Ритм', 'Ядро', 'Искра', 'Меридиан']
const areas = ['Дизайн-система', 'Мобильное приложение', 'Поиск', 'Автоматизация', 'Отчёты', 'Управление доступом',
  'Интеграции', 'Журнал событий', 'Документация', 'Уведомления', 'Аналитика', 'Импорт данных']
const projects: readonly Option[] = teams.flatMap((team, i) => areas.map((area, j) => [i + '-' + j, team + ' · ' + area] as const))
const channels: readonly Option[] = [
  ['inbox', 'Входящие', 'Во вкладку уведомлений'], ['email', 'Электронная почта', 'На указанный адрес'],
  ['mobile', 'Уведомление на телефон'], ['browser', 'Уведомление в браузере'],
  ['chat', 'Личный чат'], ['team', 'Канал команды'],
]
const frequencies: readonly Option[] = [
  ['instant', 'Сразу', 'Каждое важное событие'], ['day', 'Раз в день'], ['week', 'Раз в неделю'],
  ['custom', 'По расписанию', 'Доступно владельцу проекта', true],
]
const formats: readonly Option[] = [['brief', 'Коротко', 'Только заголовки'], ['full', 'Подробно', 'Авторы и описание изменений']]
const policies: readonly Option[] = [['skip', 'Пропустить выпуск'], ['send', 'Прислать пустую сводку']]
