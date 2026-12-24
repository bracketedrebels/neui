import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

/** Read native email validity and defer errors until review. */
export function useEmail(value: string, applied?: string) {
  const input = useRef<HTMLInputElement>(null)
  const [reviewed, setReviewed] = useState(Boolean(value && value !== applied))
  const [invalid, setInvalid] = useState(false)
  useEffect(() => { setInvalid(Boolean(input.current?.validity.typeMismatch)) }, [value])
  return { input, reviewed, setReviewed, invalid }
}

/** Track a textarea line using a caller-supplied mirror containing the value and a trailing zero-width space. */
export function useCaret(editor: RefObject<HTMLTextAreaElement>, mirror: RefObject<HTMLElement>, value: string) {
  const refresh = useRef<() => void>()
  useLayout(() => {
    const input = editor.current
    const layout = mirror.current
    const ridge = input?.closest<HTMLElement>('.neui-ridge')
    if (!input || !layout || !ridge) return
    const doc = input.ownerDocument
    const range = doc.createRange()
    const update = () => {
      const content = layout.firstChild
      if (!content || doc.activeElement !== input || !range.getBoundingClientRect) return
      const at = input.selectionDirection === 'backward' ? input.selectionStart : input.selectionEnd
      const offset = Math.min(at, Math.max(0, (content.textContent?.length ?? 1) - 1))
      range.setStart(content, offset)
      range.setEnd(content, offset + 1)
      const line = range.getBoundingClientRect()
      const box = input.getBoundingClientRect()
      const y = line.top + line.height / 2 - input.scrollTop - box.top - box.height / 2
      ridge.style.setProperty('--neui-caret-y', y + 'px')
    }
    const track = () => {
      doc.addEventListener('selectionchange', update)
      update()
    }
    const clear = () => {
      doc.removeEventListener('selectionchange', update)
      ridge.style.removeProperty('--neui-caret-y')
    }
    const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update)
    resize?.observe(layout)
    input.addEventListener('focus', track)
    input.addEventListener('scroll', update)
    input.addEventListener('blur', clear)
    refresh.current = update
    if (doc.activeElement === input) track()
    return () => {
      refresh.current = undefined
      input.removeEventListener('focus', track)
      input.removeEventListener('scroll', update)
      input.removeEventListener('blur', clear)
      resize?.disconnect()
      clear()
    }
  }, [editor, mirror])
  useLayout(() => refresh.current?.(), [value])
}

const useLayout = typeof document === 'undefined' ? useEffect : useLayoutEffect
