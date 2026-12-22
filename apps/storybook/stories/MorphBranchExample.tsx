import { useState } from 'react'
import { traversal } from '@neui-tools/json-schema'
import morph, { module as field, pathEq } from '@neui-tools/morph'
import { branching, drafts } from '@neui-tools/morph-branching'

/** Switch the invoice recipient without losing either name. */
export function InvoiceRecipient() {
  const [value, setValue] = useState<Parameters<typeof Form>[0]['value']>({ kind: 'person', name: 'Ada Lovelace' })

  return (
    <section className="w-full max-w-sm rounded-2xl border border-[#cfdfd6] bg-white p-5 text-[#172e26]">
      <Form value={value} onChange={change => {
        if (change._tag === 'Right') setValue(change.right)
      }} />
    </section>
  )
}

const { configure, predicate, validate } = morph()({
  oneOf: [
    { type: 'object', properties: { kind: { const: 'person' }, name: { type: 'string' } }, required: ['kind', 'name'] },
    { type: 'object', properties: { kind: { const: 'company' }, name: { type: 'string' } }, required: ['kind', 'name'] },
  ],
})
const { resolve } = traversal(validate)
const root = predicate(pathEq(''))
const control = 'mt-1 block w-full rounded-lg border border-[#91b2a1] bg-white px-3 py-2 text-base'
const Form = configure(
  branching(resolve),
  drafts(),
  field(root)(({ Next }) => props => (
    <fieldset className="space-y-4">
      <legend className="text-lg font-semibold">Invoice recipient</legend>
      <label className="block text-sm">
        Bill to
        <select className={control} value={props.value.kind} onChange={event => props.onChange({
          _tag: 'Right',
          right: event.currentTarget.value === 'person' ? { kind: 'person', name: '' } : { kind: 'company', name: '' },
        })}>
          <option value="person">Person</option>
          <option value="company">Company</option>
        </select>
      </label>
      <Next {...props} />
    </fieldset>
  )),
  field(root)(() => ({ value, onChange }) => (
    <label className="block text-sm">
      {value.kind === 'person' ? 'Full name' : 'Company name'}
      <input className={control} value={value.name} onChange={event => onChange({
        _tag: 'Right', right: { ...value, name: event.currentTarget.value },
      })} />
    </label>
  ))
)
