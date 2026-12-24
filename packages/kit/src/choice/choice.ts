import { useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { followExpansion, returnToStart, revealRow, useLayout, useVirtualWindow } from './window.js'

/** A stable key, its accessible title, optional detail and the disabled flag. */
export type Option<Key extends string = string> = readonly [key: Key, title: string, detail?: string, disabled?: boolean]


/** Controlled data and optional disclosure, search and windowing policies. */
export interface ChoiceOptions<Key extends string> {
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
  triggerRef?: RefObject<HTMLButtonElement>
}

/** Keep selection and the focused row stable across search and virtual window changes. */
export function useChoice<Key extends string>({
  options, selected, onChange, multiple = false, presentation = 'disclosure', triggerRef,
  searchable = options.length > 6, virtualized = options.length > 40,
}: ChoiceOptions<Key>) {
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

  const visible = new Set<number>()
  for (let i = range.first; i < range.end; i++) visible.add(i)
  // Pin keyboard targets without mounting the entire interval between the current view and a jump.
  if (open && virtualized) {
    if (focusKey !== null && indices.has(focusKey)) visible.add(indices.get(focusKey)!)
    if (!multiple && tabStop >= 0) visible.add(tabStop)
  }
  return {
    inline, open, session, selection, chosen, preview, query, filter, matches, first, selectedIndex, tabStop,
    trigger, list, search, probe, retiring, undo, setUndo, setFocusKey, expand, close, choose, escape,
    navigate, updateQuery, focusOption, visible,
  }
}

function lookup<Key extends string>(catalog: ReadonlyMap<Key, Option<Key>>) {
  return (keys: readonly Key[]) => keys.flatMap(key => {
    const option = catalog.get(key)
    return option ? [option] : []
  })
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
