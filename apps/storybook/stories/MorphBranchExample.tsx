import { useState } from 'react'
import { match, right } from 'fp-ts/lib/Either.js'
import { constVoid } from 'fp-ts/lib/function.js'
import { traversal } from '@neui-tools/json-schema'
import morph, { module as field, pathEq } from '@neui-tools/morph'
import { branching, drafts } from '@neui-tools/morph-branching'

import type { Satisfies } from '@neui-tools/json-schema'

/** Switch the invoice recipient without losing either name. */
export function InvoiceRecipient() {
  const [value, setValue] = useState<Recipient>({ kind: 'person', name: 'Ada Lovelace' })

  return (
    <section className="w-full max-w-sm rounded-2xl border border-[#cfdfd6] bg-white p-5 text-[#172e26]">
      <Form value={value} onChange={match(constVoid, setValue)} />
    </section>
  )
}

const schema = {
  oneOf: [
    { type: 'object', properties: { kind: { const: 'person' }, name: { type: 'string' } }, required: ['kind', 'name'] },
    { type: 'object', properties: { kind: { const: 'company' }, name: { type: 'string' } }, required: ['kind', 'name'] },
  ],
} as const
type Recipient = Satisfies<typeof schema>

const emptyRecipient = (kind: string) => ({
  kind: kind === 'company' ? 'company' : 'person',
  name: '',
} satisfies Recipient)

const { configure, predicate, validate } = morph()(schema)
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
        <select
          className={control}
          value={props.value.kind}
          onChange={event => props.onChange(right(emptyRecipient(event.currentTarget.value)))}
        >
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
      <input
        className={control}
        value={value.name}
        onChange={event => onChange(right({ ...value, name: event.currentTarget.value }))}
      />
    </label>
  ))
)
