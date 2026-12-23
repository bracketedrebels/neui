import { presence } from '@neui-tools/leaving/presence'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { Option } from '../choice/index.js'
import { Field, Icon, Pill, Reveal, Row } from '../primitives.js'
import { listenForSwipe } from './swipe.js'

/** One occurrence of a value. Keep the ID unique and stable across reorders. */
export interface SequenceStep<Key extends string = string> {
  id: string
  value: Key
}

/** Ordered steps may refer to the same option multiple times. */
export interface SequenceFieldProps<Key extends string = string> {
  id?: string
  name?: string
  label: string
  description?: string
  options: readonly Option<Key>[]
  steps: readonly SequenceStep<NoInfer<Key>>[]
  onChange: (steps: SequenceStep<Key>[]) => void
}

/** An editable sequence with inline move controls, reversible removal and an option picker. */
export function SequenceField<Key extends string>({
  id: suppliedId, name, label, description, options, steps, onChange,
}: SequenceFieldProps<Key>) {
  const key = useId()
  const id = suppliedId ?? key
  const titles = new Map(options.map(([value, title]) => [value, title]))
  const [adding, setAdding] = useState(false)
  const [active, setActive] = useState<string>()
  const [undo, setUndo] = useState<{ index: number; step: SequenceStep<Key> }>()
  const [status, setStatus] = useState('')
  const addButton = useRef<HTMLButtonElement>(null)
  const choices = useRef<HTMLDivElement>(null)
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const pending = useRef<string>()
  const serial = useRef(0)
  useEffect(() => {
    const doc = addButton.current?.ownerDocument
    if (doc) return listenForSwipe(doc)
  }, [])
  useCommit(() => {
    if (adding) choices.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus()
  }, [adding])
  useCommit(() => {
    if (pending.current !== undefined) buttons.current.get(pending.current)?.focus()
    pending.current = undefined
  }, [steps])

  function move(index: number, offset: number) {
    const target = index + offset
    if (target < 0 || target >= steps.length) return
    const next = [...steps]
    const [step] = next.splice(index, 1)
    next.splice(target, 0, step)
    pending.current = step.id
    setUndo(undefined)
    onChange(next)
    setStatus(`Шаг ${target + 1}. ${titles.get(step.value)}.`)
  }
  function remove(index: number) {
    const step = steps[index]
    setUndo({ step, index })
    pending.current = steps[index + 1]?.id ?? steps[index - 1]?.id
    if (pending.current === undefined) addButton.current?.focus()
    setActive(undefined)
    onChange(steps.filter(item => item.id !== step.id))
    setStatus(`Удалён шаг ${index + 1}. ${titles.get(step.value)}.`)
  }
  function restore() {
    if (!undo) return
    const restored = [...steps]
    restored.splice(undo.index, 0, undo.step)
    pending.current = undo.step.id
    onChange(restored)
    setUndo(undefined)
    setStatus('Шаг восстановлен.')
  }
  function append(value: Key) {
    let nextId = key + '-' + serial.current++
    while (steps.some(step => step.id === nextId)) nextId = key + '-' + serial.current++
    setUndo(undefined)
    onChange([...steps, { id: nextId, value }])
    setStatus(`Добавлен шаг ${steps.length + 1}. ${titles.get(value)}.`)
  }
  function renderStep(step: SequenceStep<Key>, index: number) {
    const ordinal = index + 1
    const open = active === step.id
    const controls = id + '-actions-' + encodeURIComponent(step.id)
    const title = titles.get(step.value) ?? step.value
    return <li key={step.id} className="neui-collapse-block">
      <div className="neui-reveal-clip" onKeyDown={event => {
        if (event.key === 'Escape') {
          setActive(undefined)
          buttons.current.get(step.id)?.focus()
        }
      }}>
        <div className="neui-swipe-right neui-tag neui-focus-trackable neui-ripple" data-neui-swipe-open={open}>
          <button type="button" className="neui-swipe-content neui-tag-name"
            aria-expanded={open} aria-controls={open ? controls : undefined}
            ref={el => { if (el) buttons.current.set(step.id, el); else buttons.current.delete(step.id) }}
            aria-label={ordinal + '. ' + title} aria-describedby={id + '-help'}
            aria-keyshortcuts="Delete Backspace" onClick={e => {
              e.currentTarget.focus({ preventScroll: true })
              setAdding(false)
              setActive(open ? undefined : step.id)
            }}
            onKeyDown={event => {
              if (event.key === 'Delete' || event.key === 'Backspace') {
                event.preventDefault()
                if (!event.repeat) remove(index)
              }
            }}>{title}</button>
          <button type="button" className="neui-swipe-action" aria-label={'Удалить шаг ' + ordinal}
            aria-hidden={!open} tabIndex={open ? 0 : -1} onClick={() => remove(index)}>
            <span className="neui-tag-word"><span>Удалить</span></span>
          </button>
          <span className="neui-tag-icon neui-step-icon" aria-hidden="true">
            <span>{ordinal}.</span><Icon name="trash" />
          </span>
        </div>
        <Reveal open={open}>
          <div className="neui-step-actions" id={controls}>
            <Pill.Action disabled={index === 0} onClick={() => move(index, -1)}>Вверх</Pill.Action>
            <Pill.Action disabled={index === steps.length - 1} onClick={() => move(index, 1)}>Вниз</Pill.Action>
          </div>
        </Reveal>
      </div>
    </li>
  }

  return <Field id={id} label={label} description={description} meta={<>
    {undo && !steps.some(step => step.id === undo.step.id) && <Pill.Action onClick={restore}>Вернуть шаг</Pill.Action>}
    <Pill.Action ref={addButton} aria-expanded={adding} aria-controls={adding ? id + '-add' : undefined}
      onClick={() => { setActive(undefined); setAdding(!adding) }}>{adding ? 'Свернуть список' : 'Добавить шаг'}</Pill.Action>
  </>}>
    <span className="neui-tag-help" id={id + '-help'}>Нажмите на шаг для изменения порядка. Для удаления потяните вправо или нажмите Delete.</span>
    <ol className="neui-tags" aria-labelledby={id + '-label'}>{presence(steps.map(renderStep), true)}</ol>
    {name && steps.map(step => <input key={step.id} type="hidden" name={name} value={step.value} />)}
    {!steps.length && <p className="neui-note">Нет шагов.</p>}
    <Reveal open={adding} returnFocusRef={addButton}>
      <div ref={choices} id={id + '-add'} role="group" aria-label="Добавить шаг"
        onKeyDown={event => { if (event.key === 'Escape') setAdding(false) }}>
        {options.map(([value, title, detail, disabled]) => <Row as="button" key={value}
          disabled={disabled} description={detail} leading={<Icon name="plus" />} onClick={() => append(value)}>{title}</Row>)}
      </div>
    </Reveal>
    <span className="neui-tag-help" role="status">{status}</span>
  </Field>
}

const useCommit = typeof document === 'undefined' ? useEffect : useLayoutEffect
