import { useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, ReactNode, RefObject } from 'react'
import { Field, Icon, Pill, Reveal, Row } from '../primitives.js'
import { followExpansion, returnToStart, revealRow, useLayout, useVirtualWindow } from './window.js'

/** A stable key, its accessible title, optional detail and the disabled flag. */
export type Option<Key extends string = string> = readonly [key: Key, title: string, detail?: string, disabled?: boolean]

/** Controlled native radio or checkbox. A disclosure replaces the control with a summary button. */
export interface OptionRowProps<Key extends string = string> {
  option: Option<Key>
  selected: boolean
  onChoose: (key: Key) => void
  id?: string
  name?: string
  multiple?: boolean
  disclosure?: { controls: string; expand: () => void }
  tabIndex?: number
  position?: number
  size?: number
}

/** Render a persistent round or square selection mark independently of focus. */
export function Mark({ selected, round = false }: { selected: boolean; round?: boolean }) {
  return <span aria-hidden="true" className={round ? 'neui-check-radio' : 'neui-check-box'}
    style={{ '--neui-check-level': selected ? 1 : 0 } as CSSProperties} />
}

/** One full-width target. The native control owns selection and the enclosing row owns focus geometry. */
export function OptionRow<Key extends string>({
  option: [key, title, detail, disabled], id, name, multiple, selected, onChoose, disclosure, position, size, tabIndex,
}: OptionRowProps<Key>) {
  const marker = <Mark selected={selected} round={!multiple} />
  if (disclosure) return <Row as="button" className="neui-choice" id={id} leading={marker} description={detail}
    aria-expanded={false} aria-controls={disclosure.controls} onClick={disclosure.expand}>{title}</Row>
  return <Row as="label" className="neui-choice" leading={marker} description={detail}>
    <input id={id} name={name} className="neui-option" type={multiple ? 'checkbox' : 'radio'}
      aria-posinset={position} aria-setsize={size} tabIndex={tabIndex}
      value={key} disabled={disabled} checked={selected} onChange={() => onChoose(key)} />
    {title}
  </Row>
}

/** Choice data and options for an in-flow picker. Keys are inferred from the catalogue. */
export interface ChoicePickerProps<Key extends string = string> {
  id?: string
  name: string
  label: string
  options: readonly Option<Key>[]
  selected: readonly NoInfer<Key>[]
  onChange: (selected: NoInfer<Key>[]) => void
  multiple?: boolean
  /** Inline keeps the source order. The default disclosure promotes selections on each open. */
  presentation?: 'inline' | 'disclosure'
  /** Defaults to true for more than six options. */
  searchable?: boolean
  /** Defaults to true for more than forty options. Requires a uniform row height. */
  virtualized?: boolean
  /** Allow one-step reset and restoration. */
  clearable?: boolean
  emptyLabel?: string
  searchLabel?: string
  actionLabel?: string
  description?: ReactNode
  recovery?: ReactNode
  triggerRef?: RefObject<HTMLButtonElement>
}

/**
 * Select one or multiple values in the form's own scroll flow.
 * Filtering, recycling rows and closing the panel never change the submitted values.
 */
export function ChoicePicker<Key extends string>({
  id: explicitId, name, label, options, selected, onChange, multiple = false, presentation = 'disclosure',
  clearable, emptyLabel = 'Выбрать', searchLabel = 'Поиск', actionLabel = label, description, recovery, triggerRef,
  searchable = options.length > 6, virtualized = options.length > 40,
}: ChoicePickerProps<Key>) {
  const uid = useId()
  const id = explicitId ?? uid
  const panel = id + '-options'
  const inline = presentation === 'inline'
  const [session, setSession] = useState<readonly Key[] | null>(null)
  const [query, setQuery] = useState('')
  const [undo, setUndo] = useState<readonly Key[] | null>(null)
  const [retiring, setRetiring] = useState<readonly Option<Key>[]>([])
  const [focusKey, setFocusKey] = useState<Key | null>(null)
  const pending = useRef<'search' | { key: Key } | null>(null)
  const search = useRef<HTMLInputElement>(null)
  const localTrigger = useRef<HTMLButtonElement>(null)
  const trigger = triggerRef ?? localTrigger
  const open = inline || session !== null
  const selection = useMemo(() => new Set(multiple ? selected : selected.slice(0, 1)), [multiple, selected])
  const catalog = useMemo(() => new Map(options.map(option => [option[0], option])), [options])
  const chosen = lookup(catalog)(Array.from(selection))
  const preview = chosen.length > 2 ? chosen.slice(0, 1) : chosen

  // Freeze only the initial preference, so live catalogue edits still update labels and availability.
  const order = useMemo(() => {
    if (inline || !session?.length) return options
    const pinned = new Set(session)
    return [...lookup(catalog)(session),
      ...options.filter(([key]) => !pinned.has(key))]
  }, [inline, session, options, catalog])
  const filter = searchable && open ? normalize(query) : ''
  const matches = useMemo(() => {
    if (!filter) return order
    const terms = filter.split(/\s+/)
    return order.filter(([, title, detail]) => {
      const text = normalize(title + ' ' + (detail ?? ''))
      return terms.every(term => text.includes(term))
    })
  }, [order, filter])
  const indices = useMemo(() => new Map(matches.map(([key], i) => [key, i])), [matches])
  const { list, probe, range } = useVirtualWindow({ count: open ? matches.length : 0, enabled: virtualized && open })
  const first = useMemo(() => nextEnabled(matches, 0, 1), [matches])
  const selectedIndex = multiple || !chosen.length ? undefined : indices.get(chosen[0][0])
  const tabStop = selectedIndex !== undefined && !matches[selectedIndex][3] ? selectedIndex : first
  const caption = countLabel(options.length, chosen.length, open, multiple)

  useLayout(() => {
    if (!inline && open && list.current) return followExpansion(list.current)
  }, [open, inline, list])
  useLayout(() => {
    const target = pending.current
    if (!open || !target) return
    pending.current = null
    if (target === 'search') search.current?.focus({ preventScroll: true })
    else {
      const index = indices.get(target.key)
      const input = list.current?.querySelector<HTMLInputElement>('[data-choice-index="' + index + '"] input')
      input?.focus({ preventScroll: true })
      if (input) revealRow(input)
    }
  })
  useLayout(() => {
    if (undo && selection.size) setUndo(null)
  }, [selection, undo])

  // Keep the contracting viewport populated without leaving any retired control active.
  useLayout(() => {
    if (!retiring.length) return
    const motion = list.current?.querySelector('.neui-catalog-window')?.getAnimations?.()
      .find(animation => 'transitionProperty' in animation && animation.transitionProperty === 'height')
    if (!motion) { setRetiring([]); return }
    let cancelled = false
    const finish = () => { if (!cancelled) setRetiring([]) }
    void motion.finished.then(finish, finish)
    return () => { cancelled = true }
  }, [retiring, list])

  function expand(key?: Key, moveFocus = true) {
    if (retiring.length) setRetiring([])
    const initial = key !== undefined && !catalog.get(key)?.[3] ? key : undefined
    const target = initial ?? (searchable ? undefined : matches[first]?.[0])
    pending.current = !moveFocus ? null : target !== undefined ? { key: target } : searchable ? 'search' : null
    setFocusKey(moveFocus ? target ?? null : null)
    setSession(Array.from(selection))
  }

  function close() {
    if (virtualized) {
      // Only the animated window remains on close. Rows from the scroll
      // buffer and the full-height tail would never be painted.
      const height = list.current?.querySelector('.neui-catalog-window')?.getBoundingClientRect().height
      const pitch = probe.current?.getBoundingClientRect().height
      const firstHidden = Math.max(1, preview.length)
      const end = height && pitch ? Math.ceil(height / pitch) : range.end - range.first
      setRetiring(matches.slice(firstHidden, end))
    }
    trigger.current?.focus({ preventScroll: true })
    returnToStart(list.current)
    setSession(null)
    setQuery('')
    setFocusKey(null)
  }

  function updateQuery(value: string) {
    returnToStart(list.current)
    setQuery(value)
    setFocusKey(null)
  }

  function choose(key: Key) {
    setUndo(null)
    if (!multiple) {
      if (!selection.has(key)) onChange([key])
    } else {
      const next = new Set(selection)
      if (!next.delete(key)) next.add(key)
      onChange(Array.from(next))
    }
  }

  function focusOption(index: number) {
    const key = matches[index][0]
    // A keyboard jump must be able to reach the tail even during the first opening frame.
    if (virtualized && (index < range.first || index >= range.end)) {
      const field = list.current?.closest('.neui-ridge')
      for (const motion of field?.getAnimations?.({ subtree: true }) ?? []) {
        if ('transitionProperty' in motion && ['height', 'max-height', 'grid-template-rows'].includes(String(motion.transitionProperty))) {
          motion.finish()
        }
      }
    }
    if (focusKey === key) {
      const current = list.current?.querySelector<HTMLInputElement>('[data-choice-index="' + index + '"] input')
      if (current) { current.focus({ preventScroll: true }); revealRow(current); return }
    }
    pending.current = { key }
    setFocusKey(key)
  }

  function escape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !open || inline || event.nativeEvent.isComposing) return
    event.preventDefault()
    close()
  }

  function navigate(event: KeyboardEvent, index: number) {
    if (event.key === 'Escape') return escape(event)
    const { key } = event
    const delta = key === 'ArrowDown' || key === 'ArrowRight' ? 1 : key === 'ArrowUp' || key === 'ArrowLeft' ? -1 : 0
    const tab = key === 'Tab' && multiple && virtualized
    const direction = tab ? event.shiftKey ? -1 : 1 : delta
    let target: number
    if (key === 'Home') target = first
    else if (key === 'End') target = nextEnabled(matches, matches.length - 1, -1)
    else if (direction) target = nextEnabled(matches, index + direction, direction)
    else return
    if (target < 0 && tab) return
    event.preventDefault()
    if (target < 0 && !multiple) target = delta > 0 ? first : nextEnabled(matches, matches.length - 1, -1)
    if (target < 0 || target === index) return
    focusOption(target)
    if (!multiple) choose(matches[target][0])
  }

  function row(index: number) {
    const option = matches[index]
    const key = option[0]
    return <div key={key} data-choice-index={index} onKeyDown={event => navigate(event, index)}
      className={virtualized ? 'neui-catalog-row' : undefined}
      style={virtualized ? { top: 'calc(' + index + ' * var(--neui-choice-height, 64px))' } : undefined}
      onFocus={() => setFocusKey(key)}>
      <OptionRow option={option} selected={selection.has(key)} name={multiple ? undefined : name} multiple={multiple} onChoose={choose}
        position={index + 1} size={matches.length} tabIndex={multiple ? undefined : index === tabStop ? 0 : -1} />
    </div>
  }

  const visible = new Set<number>()
  for (let i = range.first; i < range.end; i++) visible.add(i)
  // Pin keyboard targets without mounting the entire interval between the current view and a jump.
  if (open && virtualized) {
    if (focusKey !== null && indices.has(focusKey)) visible.add(indices.get(focusKey)!)
    if (!multiple && tabStop >= 0) visible.add(tabStop)
  }
  const rows = Array.from(visible).sort((a, b) => a - b).map(row)
  const summary = preview.length ? preview.map((option, i) =>
    <OptionRow key={i} option={option} multiple={multiple} selected onChoose={choose}
      disclosure={{ controls: panel, expand: () => expand(option[0]) }} />)
    : <Row as="button" className="neui-choice" aria-controls={panel} aria-expanded={false}
      leading={<Icon name="list" />} onClick={() => expand()}>{emptyLabel}</Row>
  const fixed = multiple && session?.length === 2 ? 2 : 1
  const nativeRadio = !multiple && open && selectedIndex !== undefined && !matches[selectedIndex][3]

  return <Field id={id} label={label} description={description}
    header={searchable && <Reveal open={open}>
      <Row className="neui-choice-search neui-entry" onKeyDown={escape} leading={<Icon name="search" />}
        trailing={query && <button type="button" aria-label="Очистить поиск" className="neui-choice-clear neui-focus-trackable"
          onClick={() => { updateQuery(''); search.current?.focus({ preventScroll: true }) }}><Icon name="clear" /></button>}>
        <input ref={search} type="search" className="neui-field-input" value={query} disabled={!open}
          aria-label={searchLabel} placeholder={searchLabel} aria-controls={panel} onChange={e => updateQuery(e.target.value)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'ArrowDown' || event.key === 'Enter') {
              event.preventDefault()
              if (first >= 0) focusOption(first)
            }
          }} />
      </Row>
    </Reveal>}
    meta={(!inline || clearable || recovery) && <>
      {!inline && <Pill.Action onKeyDown={escape} ref={trigger} aria-expanded={open} aria-controls={panel}
        aria-label={(open ? 'Свернуть ' : 'Раскрыть ') + actionLabel + '. ' + caption}
        onClick={event => open ? close() : expand(undefined, event.detail === 0)}>
        {caption}<Icon className="neui-choice-chevron" name="chevron-down" to="chevron-up" active={open} />
      </Pill.Action>}
      {clearable && (selection.size > 0 || undo) && <Pill.Action onKeyDown={escape}
        aria-label={(undo ? 'Вернуть ' : 'Сбросить ') + actionLabel}
        onClick={() => {
          if (undo) { onChange([...undo]); setUndo(null) }
          else { setUndo(Array.from(selection)); onChange([]) }
        }}>{undo ? 'Вернуть' : 'Сбросить'}</Pill.Action>}
      {recovery}
    </>}>
    <div id={panel} ref={list} role={open && !multiple ? 'radiogroup' : undefined}
      aria-labelledby={open && !multiple ? id + '-label' : undefined}
      className={virtualized ? 'neui-catalog' : undefined}
      style={virtualized ? { '--neui-catalog-rows': open ? matches.length : Math.max(1, preview.length) } as CSSProperties : undefined}>
      {virtualized ? <>
        <div className="neui-catalog-window" aria-hidden="true" />
        <div className="neui-pitch" ref={probe} aria-hidden="true" />
        {open ? rows : <div className="neui-catalog-row">{summary}
          {retiring.map(([key, title, detail]) =>
            <Row key={key} aria-hidden="true" className="neui-choice" description={detail}
              leading={<Mark selected={selection.has(key)} round={!multiple} />}>{title}</Row>)}
        </div>}
      </> : inline ? rows : <>
        {open ? rows.slice(0, fixed) : summary}
        <Reveal open={open}>{rows.slice(fixed)}</Reveal>
      </>}
    </div>
    {open && !options.length && <p className="neui-note" role="status">Нет вариантов</p>}
    {filter && !!options.length && <p className="neui-note" role="status">{matches.length
      ? 'Найдено: ' + matches.length : 'Совпадений нет. Попробуйте другой запрос.'}</p>}
    {/* The model fills in values missing from the active native radio group. */}
    {!multiple && !selection.size && <input type="hidden" name={name} value="" />}
    {!nativeRadio && Array.from(selection).map(key => <input key={key} type="hidden" name={name} value={key} />)}
  </Field>
}

/** Props for a persistent, single-value radio group. */
export interface RadioFieldProps<Key extends string = string> {
  id?: string
  name: string
  label: string
  options: readonly Option<Key>[]
  value: NoInfer<Key> | null
  onChange: (value: NoInfer<Key>) => void
}

/** Shortcut for a permanently expanded, single-value choice. */
export function RadioField<Key extends string>({ value, onChange, ...props }: RadioFieldProps<Key>) {
  return <ChoicePicker {...props} presentation="inline" selected={value === null ? [] : [value]}
    onChange={values => onChange(values[0])} />
}

const plurals = new Intl.PluralRules('ru')
const forms: Record<string, string> = { one: 'вариант', few: 'варианта' }

function lookup<Key extends string>(catalog: ReadonlyMap<Key, Option<Key>>) {
  return (keys: readonly Key[]) => keys.flatMap(key => {
    const option = catalog.get(key)
    return option ? [option] : []
  })
}

function countLabel(total: number, selected: number, open: boolean, multiple: boolean) {
  if (multiple && open) return 'Выбрано ' + selected + ' из ' + total
  if (selected > 2) return 'Ещё ' + (selected - 1) + ' из ' + total + ' вариантов'
  return total + ' ' + (forms[plurals.select(total)] ?? 'вариантов')
}

function nextEnabled(options: readonly Option[], index: number, direction: number) {
  for (let i = index; i >= 0 && i < options.length; i += direction) {
    if (!options[i][3]) return i
  }
  return -1
}

function normalize(input: string) {
  return input.trim().toLocaleLowerCase('ru').replaceAll('ё', 'е')
}
