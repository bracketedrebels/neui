import { createRef } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { contour } from './geometry.js'
import { Field, Pill, Reveal, Ridge, Row } from './index.js'

afterEach(cleanup)

test('native section, content and sticky edges do not introduce a scroll viewport', () => {
  const { container } = render(<Ridge id="ports" label="Ports" header={<input type="search" />} meta={<Pill.Status>2</Pill.Status>}>
    <ul><li>HDMI</li><li>USB</li></ul>
  </Ridge>)
  expect([...container.querySelector('section')!.children].map(el => el.tagName)).toEqual(['HEADER', 'UL', 'FOOTER'])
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

test('label and lamps share the uncut perimeter even when the pinned area shrinks', () => {
  const width = 300, height = 220, radius = 24
  const path = contour({ width, height, radius })
  const length = 2 * (width + height - 4 * radius) + 2 * Math.PI * radius
  const distance = (v: string) => parseFloat(v) * length / 100
  expect(distance(path.gapAt)).toBe(0)
  expect(distance(path.gapLength)).toBe(0)
  const { rightAt, leftAt, span } = path.lights(height / 2, 48)
  expect(distance(span)).toBeCloseTo(48)
  expect(distance(leftAt) - distance(rightAt)).toBeCloseTo(length / 2)
  expect(path.lights(-300, 48).span).toBe('0%')
  expect(path.lights(600, 48).span).toBe('0%')
  expect(contour({ width: 40, height: 40, radius: 25 }).gapLength).toBe('0%')
})

test('the notch runs up the left rail and across the top while both lamps stay level', () => {
  const width = 300, height = 220, radius = 43, actionRadius = 23
  const caption = { right: 164, drop: 9 }
  const path = contour({ width, height, radius, actionRadius, caption })
  const length = 2 * (width + height) - (2 - Math.PI / 2) * (2 * radius + actionRadius)
  const distance = (v: string) => parseFloat(v) * length / 100
  expect(distance(path.gapAt)).toBeCloseTo(length - 9)
  expect(distance(path.gapLength)).toBeCloseTo(173)
  const { rightAt, leftAt, span } = path.lights(92, 48)
  expect(distance(span)).toBeCloseTo(48)
  expect(distance(leftAt)).toBeCloseTo(length - 92 - 24)
  expect(distance(rightAt)).toBeCloseTo(width - radius + Math.PI * radius / 2 + 92 - radius - 24)
})
