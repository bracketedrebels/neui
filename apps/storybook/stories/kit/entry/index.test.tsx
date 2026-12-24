import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { EmailField, NumberField, SequenceField, TagField, TextField } from './index.js'

afterEach(cleanup)

function Tags() {
  const [values, setValues] = useState(['alpha', 'beta', 'gamma'])
  const [draft, setDraft] = useState('')
  return <form><TagField label="Labels" name="labels" tags={values} draft={draft}
    onChange={(tags, text) => { setValues(tags); setDraft(text) }} /></form>
}

function payload() {
  return new FormData(document.querySelector('form')!)
}

function button(name: string) {
  return screen.getByRole('button', { name })
}

it('keeps composition intact, trims once, deduplicates and never serializes a tag draft', () => {
  render(<Tags />)
  const editor = screen.getByRole<HTMLInputElement>('textbox', { name: 'Labels' })
  fireEvent.change(editor, { target: { value: '  blue   ' } })
  fireEvent.keyDown(editor, { key: 'Enter', isComposing: true })
  fireEvent.keyDown(editor, { key: 'Enter', keyCode: 229 })
  expect(payload().getAll('labels')).toEqual(['alpha', 'beta', 'gamma'])
  fireEvent.keyDown(editor, { key: 'Enter' })
  expect(editor.value).toBe('')
  fireEvent.change(editor, { target: { value: 'blue' } })
  fireEvent(editor, new InputEvent('beforeinput', { cancelable: true, inputType: 'insertParagraph' }))
  expect(editor.value).toBe('')
  expect(payload().getAll('labels')).toEqual(['blue', 'alpha', 'beta', 'gamma'])
})

it('separates focus from deletion, skips repeated keys, and restores at the same position', () => {
  render(<Tags />)
  const editor = screen.getByRole<HTMLInputElement>('textbox')
  fireEvent.keyDown(editor, { key: 'Backspace' })
  expect(document.activeElement).toBe(button('alpha'))
  fireEvent.keyDown(button('alpha'), { key: 'ArrowDown' })
  expect(document.activeElement).toBe(button('beta'))
  fireEvent.keyDown(button('beta'), { key: 'Backspace', repeat: true })
  expect(payload().getAll('labels')).toHaveLength(3)
  fireEvent.keyDown(button('beta'), { key: 'Delete' })
  expect(document.activeElement).toBe(button('gamma'))
  expect(payload().getAll('labels')).toEqual(['alpha', 'gamma'])
  fireEvent.click(button('Вернуть удалённый тег'))
  expect(document.activeElement).toBe(editor)
  expect(payload().getAll('labels')).toEqual(['alpha', 'beta', 'gamma'])
})

it('retains the inert outgoing row without its submitted value and reuses it on early undo', async () => {
  render(<Tags />)
  const beta = button('beta')
  const row = beta.closest('li')!
  let finish!: () => void
  const finished = new Promise<void>(resolve => { finish = resolve })
  Object.defineProperty(row, 'getAnimations', { value: () => [{
    transitionProperty: 'opacity', effect: { target: row }, finished,
  }] })
  fireEvent.click(beta)
  fireEvent.click(button('Удалить тег «beta»'))
  expect(row.hasAttribute('inert')).toBe(true)
  expect(payload().getAll('labels')).toEqual(['alpha', 'gamma'])
  fireEvent.click(button('Вернуть удалённый тег'))
  await act(async () => finish())
  expect(button('beta')).toBe(beta)
  expect(row.hasAttribute('inert')).toBe(false)
})

it('uses one undoable operation for a swipe without requiring a DOM installer', () => {
  render(<Tags />)
  const label = button('alpha')
  const action = label.parentElement!.querySelector('button.neui-swipe-action')!
  Object.defineProperty(action, 'offsetWidth', { value: 80 })
  const dispatch = (target: EventTarget, type: string, x: number) => fireEvent(target as HTMLElement, Object.assign(
    new MouseEvent(type, { bubbles: true, clientX: x, button: 0 }), { pointerId: 7, isPrimary: true, pointerType: 'touch' },
  ))
  dispatch(label, 'pointerdown', 10)
  dispatch(window, 'pointermove', 130)
  dispatch(window, 'pointerup', 130)
  expect(payload().getAll('labels')).toEqual(['beta', 'gamma'])
  fireEvent.click(button('Вернуть удалённый тег'))
  expect(payload().getAll('labels')).toEqual(['alpha', 'beta', 'gamma'])
})

it('shows the remaining count at 50, links errors and descriptions and keeps native control types', () => {
  const onChange = vi.fn()
  const props = { label: 'Message', description: 'Visible', limit: 52, onChange }
  const { rerender } = render(<TextField {...props} value="a" />)
  const editor = screen.getByRole('textbox', { name: 'Message' })
  expect(editor.tagName).toBe('TEXTAREA')
  expect(screen.queryByText(/Остал/)).toBeNull()
  rerender(<TextField {...props} value="ab" error="Review" />)
  expect(screen.getByText('Осталось 50 символов')).toBeTruthy()
  const ids = editor.getAttribute('aria-describedby')!.split(' ')
  expect(ids.map(id => document.getElementById(id)?.textContent)).toEqual(['Visible', 'Review', 'Осталось 50 символов'])
  fireEvent.change(editor, { target: { value: 'new' } })
  expect(onChange).toHaveBeenCalledWith('new')
  rerender(<TextField label="Message" value="ab" type="tel" readOnly />)
  expect(screen.getByRole<HTMLInputElement>('textbox').type).toBe('tel')
})

it('publishes the last valid address while a new address is partial', () => {
  function Form() {
    const [[value, applied], update] = useState(['', ''])
    return <form><EmailField label="Address" name="to" value={value} applied={applied}
      onChange={(text, next) => update([text, next])} /></form>
  }
  render(<Form />)
  const editor = screen.getByRole('textbox')
  fireEvent.change(editor, { target: { value: 'first@example.org' } })
  fireEvent.change(editor, { target: { value: 'other@' } })
  expect(editor.getAttribute('aria-invalid')).toBe('false')
  fireEvent.blur(editor)
  expect(editor.getAttribute('aria-invalid')).toBe('true')
  expect(payload().get('to')).toBe('first@example.org')
  fireEvent.change(editor, { target: { value: '' } })
  expect(payload().get('to')).toBe('')
})

it('accepts fractional steps, preserves free drafts, and returns focus on Escape from the range', () => {
  function Form() {
    const [[draft, applied], update] = useState<[string, number]>(['0.1', 0.1])
    return <form><NumberField label="Duration" name="duration" min={0.1} max={3} step={0.1}
      draft={draft} applied={applied} onChange={(text, next) => update([text, next])} /></form>
  }
  render(<Form />)
  const editor = screen.getByRole<HTMLInputElement>('textbox')
  fireEvent.focus(editor)
  fireEvent.change(editor, { target: { value: '0,3' } })
  expect(payload().get('duration')).toBe('0.3')
  for (const draft of ['-', '1,', '1.23', '32']) {
    fireEvent.change(editor, { target: { value: draft } })
    expect(editor.value).toBe(draft)
    expect(payload().get('duration')).toBe('0.3')
  }
  const slider = screen.getByRole('slider')
  fireEvent.change(slider, { target: { value: '2' } })
  expect(editor.value).toBe('2')
  fireEvent.keyDown(slider, { key: 'Escape' })
  expect(document.activeElement).toBe(editor)
  expect(screen.queryByRole('slider')).toBeNull()
})

it('orders duplicate choices by stable identity and restores a removed step without disturbing the rest', () => {
  function Form() {
    const [steps, update] = useState<{ id: string; value: 'x' | 'y' }[]>([{ id: 'a', value: 'x' }, { id: 'b', value: 'y' }])
    return <form><SequenceField label="Steps" name="steps" steps={steps} onChange={update}
      options={[[ 'x', 'First' ], [ 'y', 'Second' ]]} /></form>
  }
  render(<Form />)
  fireEvent.click(button('Добавить шаг'))
  expect(document.activeElement).toBe(button('First'))
  fireEvent.click(button('First'))
  expect(payload().getAll('steps')).toEqual(['x', 'y', 'x'])
  const last = button('3. First')
  fireEvent.click(last)
  fireEvent.click(button('Вверх'))
  expect(document.activeElement).toBe(last)
  expect(payload().getAll('steps')).toEqual(['x', 'x', 'y'])
  fireEvent.keyDown(last, { key: 'Delete' })
  expect(payload().getAll('steps')).toEqual(['x', 'y'])
  fireEvent.click(button('Вернуть шаг'))
  expect(payload().getAll('steps')).toEqual(['x', 'x', 'y'])
  expect(document.activeElement).toBe(button('2. First'))
})
