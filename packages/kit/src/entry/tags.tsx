import { presence } from '@neui-tools/leaving/presence'
import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Field, Icon, Pill, Reveal, Row } from '../primitives.js'
import { listenForSwipe } from './swipe.js'

/** A unique ordered set of strings and an independent editor draft. */
export interface TagFieldProps {
  id?: string
  label: string
  name?: string
  tags: readonly string[]
  draft: string
  placeholder?: string
  /** Optional application-owned policy for showing the hint on a touch tap. */
  showGuide?: () => boolean
  onChange: (tags: string[], draft: string) => void
}

/** Adds trimmed tags with Enter and supports reversible swipe, button and keyboard deletion. */
export function TagField({
  id: suppliedId, label, name, tags, draft, placeholder = 'Добавьте тег', showGuide = firstTouch, onChange,
}: TagFieldProps) {
  const key = useId()
  const id = suppliedId ?? key
  const input = useRef<HTMLInputElement>(null)
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const [open, setOpen] = useState<string>()
  const [guide, setGuide] = useState<string>()
  const pointerType = useRef('')
  const dismissed = useRef(false)
  const [undo, setUndo] = useState<Removed>()
  useEffect(() => {
    const doc = input.current?.ownerDocument
    if (doc) return listenForSwipe(doc)
  }, [])

  function focusTag(value?: string) {
    const target = value === undefined ? input.current : buttons.current.get(value)
    target?.focus({ preventScroll: true })
  }
  function erase(value: string) {
    const index = tags.indexOf(value)
    if (index < 0) return
    const removed = { value, next: tags[index + 1], index }
    focusTag(removed.next ?? tags[index - 1])
    setOpen(undefined)
    setGuide(undefined)
    setUndo(removed)
    onChange(tags.filter(tag => tag !== value), draft)
  }
  function edit(key: string, prevent: () => void) {
    if (key === 'Enter') {
      prevent()
      const value = draft.trim()
      if (!value) return
      setUndo(undefined)
      onChange(tags.includes(value) ? [...tags] : [value, ...tags], '')
    }
    if (key === 'Backspace' && tags.length && input.current?.selectionStart === 0 && input.current.selectionEnd === 0) {
      prevent()
      focusTag(tags[0])
    }
  }
  // Mobile keyboards can submit edits without a usable keydown event.
  useEffect(() => {
    const node = input.current
    if (!node) return
    function before(e: InputEvent) {
      if (e.isComposing || !e.cancelable) return
      if (e.inputType === 'deleteContentBackward') edit('Backspace', () => e.preventDefault())
      if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') edit('Enter', () => e.preventDefault())
    }
    node.addEventListener('beforeinput', before)
    return () => node.removeEventListener('beforeinput', before)
  })
  function tagKey(event: KeyboardEvent, value: string) {
    const i = tags.indexOf(value)
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault()
      if (!event.repeat) erase(value)
    } else if (event.key === 'Escape' || event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      focusTag(event.key === 'Escape' ? undefined : event.key === 'ArrowUp' ? tags[i - 1] : tags[i + 1] ?? value)
    }
  }
  const recovery = undo && !tags.includes(undo.value) && <Pill.Action aria-label="Вернуть удалённый тег" onClick={() => {
    const next = undo.next === undefined ? -1 : tags.indexOf(undo.next)
    const restored = [...tags]
    restored.splice(next < 0 ? undo.index : next, 0, undo.value)
    onChange(restored, draft)
    setUndo(undefined)
    focusTag()
  }}>Вернуть тег</Pill.Action>

  function tag(value: string) {
    const expanded = open === value, teaching = guide === value
    return <li key={value} className="neui-collapse-block">
      <div className="neui-reveal-clip">
        <div className="neui-swipe-right neui-tag neui-focus-trackable neui-ripple"
          data-neui-swipe-open={expanded} data-guide={teaching || undefined}
          onBlur={e => {
            if (e.currentTarget.contains(e.relatedTarget)) return
            setOpen(old => old === value ? undefined : old)
            setGuide(old => old === value ? undefined : old)
          }}
          onPointerDownCapture={e => {
            pointerType.current = e.pointerType
            dismissed.current = teaching
            if (teaching) setGuide(undefined)
          }}>
          <button type="button" className="neui-swipe-content neui-tag-name"
            ref={node => { if (node) buttons.current.set(value, node); else buttons.current.delete(value) }}
            aria-expanded={expanded} aria-describedby={teaching ? id + '-hint' : id + '-help'}
            aria-keyshortcuts="Delete Backspace"
            onKeyDown={e => {
              pointerType.current = ''
              dismissed.current = false
              tagKey(e, value)
            }}
            onClick={e => {
              e.currentTarget.focus({ preventScroll: true })
              if (dismissed.current) {
                dismissed.current = false
                return
              }
              if (e.detail && ['touch', 'pen'].includes(pointerType.current) && showGuide()) {
                setGuide(value)
                setOpen(undefined)
              } else {
                setGuide(undefined)
                setOpen(expanded ? undefined : value)
              }
            }}>{value}</button>
          <button type="button" className="neui-swipe-action" aria-label={'Удалить тег «' + value + '»'}
            aria-hidden={!expanded} tabIndex={expanded ? 0 : -1} onClick={() => erase(value)}
            onKeyDown={e => { if (e.key === 'Escape') focusTag() }}>
            <span className="neui-tag-word"><span>Удалить</span></span>
          </button>
          <Icon name="tag" to="trash" active={expanded} className="neui-tag-icon" />
        </div>
        <Reveal open={teaching}>
          <p className="neui-note neui-tag-hint" id={teaching ? id + '-hint' : undefined}>Потяни вправо для удаления</p>
        </Reveal>
      </div>
    </li>
  }

  return <Field id={id} label={label} meta={recovery}>
    <Row as="label" className="neui-entry" leading={<Icon name="tag" />}>
      <input ref={input} type="text" enterKeyHint="enter" className="neui-field-input"
        aria-labelledby={id + '-label'} aria-describedby={id + '-help'} placeholder={placeholder} value={draft}
        onChange={e => {
          setUndo(undefined)
          onChange([...tags], e.currentTarget.value)
        }} onKeyDown={e => {
          if (!e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229) edit(e.key, () => e.preventDefault())
        }} />
    </Row>
    <span className="neui-tag-help" id={id + '-help'}>Enter добавляет тег. Backspace в начале ввода выбирает последний добавленный тег.
      Выбранный тег можно удалить клавишей Delete или свайпом вправо.</span>
    <ul className="neui-tags" aria-labelledby={id + '-label'}>{presence(tags.map(tag), true)}</ul>
    {name && tags.map(value => <input key={value} type="hidden" name={name} value={value} />)}
  </Field>
}

type Removed = { value: string; next?: string; index: number }

const guideKey = 'neui:tag-swipe-guide:v1'
let seenInMemory = false

function firstTouch() {
  try {
    if (sessionStorage.getItem(guideKey)) return false
    sessionStorage.setItem(guideKey, 'seen')
  } catch {
    if (seenInMemory) return false
  }
  seenInMemory = true
  return true
}
