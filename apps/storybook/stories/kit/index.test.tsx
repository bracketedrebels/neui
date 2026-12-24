import { createRef } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { Field, Pill, Reveal, Row } from './primitives.js'

afterEach(cleanup)

test('native section, content and sticky edges do not introduce a scroll viewport', () => {
  const { container } = render(<section id="ports" className="neui-ridge" aria-labelledby="ports-label">
    <span className="neui-contour ls ls-gap" aria-hidden="true" />
    <header><span id="ports-label" className="neui-caption">Ports</span><input type="search" /></header>
    <ul><li>HDMI</li><li>USB</li></ul>
    <footer><Pill.Status>2</Pill.Status></footer>
  </section>)
  expect([...container.querySelector('section')!.children].map(el => el.tagName)).toEqual(['SPAN', 'HEADER', 'UL', 'FOOTER'])
  expect(screen.getByRole('region', { name: 'Ports' }).id).toBe('ports')
  expect(screen.queryByRole('button')).toBeNull()
})

test('links supporting messages without stale IDs and keeps native controls usable', () => {
  const view = (error?: string) => <Field label="Mode" description="Select one" error={error}>
    <Row as="label"><input type="checkbox" />Active</Row>
    <Row as="button">Preview</Row>
  </Field>
  const { rerender } = render(view('Missing'))
  const group = screen.getByRole('group', { name: 'Mode' })
  expect(group.parentElement!.querySelector('footer')).toBeNull()
  const noteText = () => group.getAttribute('aria-describedby')!.split(' ').map(key => document.getElementById(key)?.textContent)
  expect(noteText()).toEqual(['Select one', 'Missing'])
  expect(screen.getByRole('button').getAttribute('type')).toBe('button')
  rerender(view())
  expect(noteText()).toEqual(['Select one'])
})

test('a closing editor immediately leaves form data and restores focus', () => {
  const button = createRef<HTMLButtonElement>()
  const form = (open: boolean) => <form>
    <Pill.Action ref={button}>Edit</Pill.Action>
    <Reveal open={open} returnFocusRef={button}><input name="editor" defaultValue="abc" /></Reveal>
  </form>
  const { container, rerender } = render(form(true))
  const value = () => new FormData(container.querySelector('form')!).get('editor')
  screen.getByRole('textbox').focus()
  expect(value()).toBe('abc')
  rerender(form(false))
  expect(value()).toBeNull()
  expect(document.activeElement).toBe(button.current)
})
