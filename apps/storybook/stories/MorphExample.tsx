import { useState } from 'react'
import { match, right } from 'fp-ts/lib/Either.js'
import morph, { module as field, pathEq } from '@neui-tools/morph'

import type { Satisfies } from '@neui-tools/json-schema'

/** A controlled quantity picker with a schema-enforced limit. */
export function TicketPicker() {
  const [value, setValue] = useState<Tickets>(2)
  const [errors, setErrors] = useState<Errors>([])

  const onChange = match(setErrors, (next: Tickets) => {
    setErrors([])
    setValue(next)
  })

  return (
    <section className="w-full max-w-sm rounded-2xl border border-[#cfdfd6] bg-white p-5 text-[#172e26]">
      <Form value={value} errors={errors} onChange={onChange} />
      <div className="mt-4 flex items-baseline justify-between border-t border-[#dce5df] pt-4">
        <span>Total</span>
        <strong className="text-xl tabular-nums">${value * 18}</strong>
      </div>
    </section>
  )
}

const schema = { type: 'integer', minimum: 1, maximum: 6 } as const
type Tickets = Satisfies<typeof schema>

const { configure, predicate } = morph()(schema)
const root = predicate(pathEq(''))
const button = 'h-10 w-10 cursor-pointer rounded-full border border-[#bed5c9] text-xl hover:bg-[#eaf5ee] focus-visible:outline-2 focus-visible:outline-[#186047]'
const Form = configure(
  field(root)(({ Next }) => props => (
    <fieldset>
      <legend className="text-lg font-semibold">Workshop tickets</legend>
      <p className="mb-4 text-sm text-[#486658]">$18 each · 1–6 per order</p>
      <Next {...props} />
      {props.errors.length > 0 && <p role="alert" className="mt-3 text-sm text-[#a12a21]">Choose between 1 and 6 tickets.</p>}
    </fieldset>
  )),
  field(root)(() => ({ value, onChange }) => (
    <div className="flex items-center justify-between gap-8">
      <button type="button" className={button} aria-label="Remove ticket" onClick={() => onChange(right(value - 1))}>−</button>
      <output aria-label="Tickets" className="text-2xl font-semibold tabular-nums">{value}</output>
      <button type="button" className={button} aria-label="Add ticket" onClick={() => onChange(right(value + 1))}>+</button>
    </div>
  ))
)
type Errors = NonNullable<Parameters<typeof Form>[0]['errors']>
