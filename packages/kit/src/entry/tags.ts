import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { listenForSwipe } from './swipe.js'

/** Controlled tags and their in-progress editor value. */
export interface TagOptions {
  tags: readonly string[]
  draft: string
  onChange: (tags: string[], draft: string) => void
}

/** Bind an editor and keyed actions to insertion, navigation, removal and undo. */
export function useTags({ tags, draft, onChange }: TagOptions) {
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
  function restore() {
    if (!undo || tags.includes(undo.value)) return
    const next = undo.next === undefined ? -1 : tags.indexOf(undo.next)
    const restored = [...tags]
    restored.splice(next < 0 ? undo.index : next, 0, undo.value)
    onChange(restored, draft)
    setUndo(undefined)
    focusTag()
  }
  return { input, buttons, open, setOpen, guide, setGuide, pointerType, dismissed, undo, setUndo, focusTag, erase, edit, tagKey, restore }
}

type Removed = { value: string; next?: string; index: number }
