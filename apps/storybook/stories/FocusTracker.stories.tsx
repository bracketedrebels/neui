import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import './focus-tracker.css'

const fields = ['active', 'x', 'y', 'width', 'height', 'tracker-x', 'tracker-y', 'tracker-width', 'tracker-height']
const sections = ['Sender', 'Recipient']

function GeometryTable({ form }: { form: RefObject<HTMLFormElement> }) {
  const [values, setValues] = useState<string[][]>([])
  const [targetName, setTargetName] = useState('')
  useEffect(() => {
    const node = form.current!
    const receivers = [node, ...Array.from(node.querySelectorAll('section'))]
    function update() {
      const field = node.ownerDocument.activeElement?.closest('label')
      const target = field && node.contains(field) ? field : null
      setTargetName(target?.dataset.name ?? '')
      setValues([...receivers, target].map(element => {
        if (!element) return fields.map(() => '—')
        const style = getComputedStyle(element)
        return fields.map(field => style.getPropertyValue('--neui-focus-' + field).trim())
      }))
    }
    const observer = new MutationObserver(update)
    for (const receiver of receivers) observer.observe(receiver, { attributes: true, attributeFilter: ['style'] })
    node.addEventListener('focusin', update)
    node.addEventListener('focusout', update)
    update()
    return () => {
      observer.disconnect()
      node.removeEventListener('focusin', update)
      node.removeEventListener('focusout', update)
    }
  }, [form])
  return <div className="focus-inspector">
    <p>Focused wrapper: <strong>{targetName || 'None'}</strong></p>
    <div className="focus-table-scroll" role="region" aria-label="Computed CSS properties" tabIndex={0}>
      <table>
        <caption>Computed CSS properties on each element</caption>
        <thead><tr>{['Property', 'Form', ...sections, 'Trackable'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{fields.map((field, row) => <tr key={field}>
          <th scope="row"><code>--neui-focus-{field}</code></th>
          {values.map((column, i) => <td key={i}>{column[row]}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
    <p>Trackable marks the measured wrapper. Its own properties keep their defaults. An inactive receiver retains its last geometry.</p>
  </div>
}

function NestedForm() {
  const form = useRef<HTMLFormElement>(null)
  return <div className="focus-demo">
    <p>Tab between fields, then scroll the page or resize the window while a field has focus. Blue marks the form’s selection, green the section’s.</p>
    <form className="neui-focus-tracker" ref={form} onSubmit={event => event.preventDefault()}>
      {sections.map(section => <section key={section} className="neui-focus-tracker" aria-label={section}>
        <h3>{section}</h3>
        {['Name', 'Email'].map(field => <label key={field} className="neui-focus-trackable" data-name={section + ' ' + field}>
          {field}<input aria-label={section + ' ' + field} />
        </label>)}
      </section>)}
    </form>
    <button type="button">Outside the form</button>
    <GeometryTable form={form} />
  </div>
}
const meta = { title: 'Utilities/Focus Tracker', component: NestedForm } satisfies Meta<typeof NestedForm>
export default meta
export const Nested: StoryObj<typeof meta> = {}
