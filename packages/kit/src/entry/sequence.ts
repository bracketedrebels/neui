import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { listenForSwipe } from './swipe.js'

/** One occurrence of a value. Keep the ID unique and stable across reorders. */
export interface SequenceStep<Key extends string = string> {
  id: string
  value: Key
}

/** Controlled steps with unique occurrence IDs. */
export interface SequenceOptions<Key extends string> {
  steps: readonly SequenceStep<Key>[]
  onChange: (steps: SequenceStep<Key>[]) => void
}

/** Manage repeated choices, reordering, undo and focus, reporting changes for local announcements. */
export function useSequence<Key extends string>({ steps, onChange }: SequenceOptions<Key>) {
  const key = useId()
  const [adding, setAdding] = useState(false)
  const [active, setActive] = useState<string>()
  const [undo, setUndo] = useState<{ index: number; step: SequenceStep<Key> }>()
  const [status, setStatus] = useState<{ action: 'move' | 'remove' | 'restore' | 'append'; index: number; value: Key }>()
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
    setStatus({ action: 'move', index: target, value: step.value })
  }
  function remove(index: number) {
    const step = steps[index]
    setUndo({ step, index })
    pending.current = steps[index + 1]?.id ?? steps[index - 1]?.id
    if (pending.current === undefined) addButton.current?.focus()
    setActive(undefined)
    onChange(steps.filter(item => item.id !== step.id))
    setStatus({ action: 'remove', index, value: step.value })
  }
  function restore() {
    if (!undo) return
    const restored = [...steps]
    restored.splice(undo.index, 0, undo.step)
    pending.current = undo.step.id
    onChange(restored)
    setUndo(undefined)
    setStatus({ action: 'restore', index: undo.index, value: undo.step.value })
  }
  function append(value: Key) {
    let nextId = key + '-' + serial.current++
    while (steps.some(step => step.id === nextId)) nextId = key + '-' + serial.current++
    setUndo(undefined)
    onChange([...steps, { id: nextId, value }])
    setStatus({ action: 'append', index: steps.length, value })
  }
  return { adding, setAdding, active, setActive, undo, status, addButton, choices, buttons, move, remove, restore, append }
}

const useCommit = typeof document === 'undefined' ? useEffect : useLayoutEffect
