import { useId } from 'react'
import type { CSSProperties, ReactNode, RefObject } from 'react'
import { Icon, Pill, Reveal, Row } from '../primitives.js'
import { useChoice } from '@neui-tools/kit'
import type { Option } from '@neui-tools/kit'

/** Controlled native radio or checkbox. A disclosure replaces the control with a summary button. */
export interface OptionRowProps<Key extends string = string> {
  option: Option<Key>
  selected: boolean
  onChoose: (key: Key) => void
  id?: string
  name?: string
  multiple?: boolean
  retiring?: boolean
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
  option: [key, title, detail, disabled], id, name, multiple, selected, onChoose, disclosure, retiring, position, size, tabIndex,
}: OptionRowProps<Key>) {
  const marker = <Mark selected={selected} round={!multiple} />
  if (disclosure) return <Row as="button" className="neui-choice" id={id} leading={marker} description={detail}
    aria-expanded={false} aria-controls={disclosure.controls} onClick={disclosure.expand}>{title}</Row>
  return <Row as="label" aria-hidden={retiring || undefined} className="neui-choice" leading={marker} description={detail}>
    {!retiring && <input id={id} name={name} className="neui-option" type={multiple ? 'checkbox' : 'radio'}
      aria-posinset={position} aria-setsize={size} tabIndex={tabIndex}
      value={key} disabled={disabled} checked={selected} onChange={() => onChoose(key)} />}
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
  const {
    inline, open, session, selection, chosen, preview, query, filter, matches, first, selectedIndex, tabStop,
    trigger, list, search, probe, retiring, undo, setUndo, setFocusKey, expand, close, choose, escape,
    navigate, updateQuery, focusOption, visible,
  } = useChoice({ options, selected, onChange, multiple, presentation, triggerRef, searchable, virtualized })
  const caption = countLabel(options.length, chosen.length, open, multiple)

  function row(index: number, outgoing?: Option<Key>) {
    const option = outgoing ?? matches[index]
    const key = option[0]
    return <div key={key} data-choice-index={outgoing ? undefined : index} onKeyDown={event => navigate(event, index)}
      className={virtualized ? 'neui-catalog-row' : undefined}
      style={virtualized ? { top: 'calc(' + index + ' * var(--neui-choice-height, 64px))' } : undefined}
      onFocus={() => setFocusKey(key)}>
      <OptionRow option={option} retiring={!!outgoing} selected={selection.has(key)} name={multiple ? undefined : name} multiple={multiple} onChoose={choose}
        position={index + 1} size={matches.length} tabIndex={multiple ? undefined : index === tabStop ? 0 : -1} />
    </div>
  }

  const rows = Array.from(visible).sort((a, b) => a - b).map(index => row(index))
  const summary = preview.length ? preview.map((option, i) =>
    <OptionRow key={i} option={option} multiple={multiple} selected onChoose={choose}
      disclosure={{ controls: panel, expand: () => expand(option[0]) }} />)
    : <Row as="button" className="neui-choice" aria-controls={panel} aria-expanded={false}
      leading={<Icon name="list" />} onClick={() => expand()}>{emptyLabel}</Row>
  const fixed = multiple && session?.length === 2 ? 2 : 1
  const nativeRadio = !multiple && open && selectedIndex !== undefined && !matches[selectedIndex][3]

  return <section id={id} className="neui-ridge" aria-labelledby={id + '-label'}>
    <header>
      <span className="neui-caption" id={id + '-label'}>{label}</span>
      {searchable && <Reveal open={open}>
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
    </header>
    <fieldset className="neui-group" aria-labelledby={id + '-label'}
      aria-describedby={description ? id + '-description' : undefined}>
      <div id={panel} ref={list} role={open && !multiple ? 'radiogroup' : undefined}
        aria-labelledby={open && !multiple ? id + '-label' : undefined}
        className={virtualized ? 'neui-catalog' : undefined}
        style={virtualized ? { '--neui-catalog-rows': open ? matches.length : Math.max(1, preview.length) } as CSSProperties : undefined}>
        {virtualized ? <>
          <div className="neui-catalog-window" aria-hidden="true" />
          <div className="neui-pitch" ref={probe} aria-hidden="true" />
          {/* Keep mounted rows through contraction. Remove their inputs immediately. */}
          {open ? rows : retiring.map((option, i) => row(Math.max(1, preview.length) + i, option))}
          {!open && <div className="neui-catalog-row">{summary}</div>}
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
      {description && <p className="neui-note" id={id + '-description'}>{description}</p>}
    </fieldset>
    {(!inline || clearable || recovery) && <footer>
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
    </footer>}
  </section>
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

function countLabel(total: number, selected: number, open: boolean, multiple: boolean) {
  if (multiple && open) return 'Выбрано ' + selected + ' из ' + total
  if (selected > 2) return 'Ещё ' + (selected - 1) + ' из ' + total + ' вариантов'
  return total + ' ' + (forms[plurals.select(total)] ?? 'вариантов')
}
