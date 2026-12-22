import { useState } from 'react'
import morph, { module as field, pathEq } from '@neui-tools/morph'

/** A controlled quantity picker with a schema-enforced limit. */
export function TicketPicker() {
  const [value, setValue] = useState(2)
  const [errors, setErrors] = useState<Errors>([])

  return (
    <section className="w-full max-w-sm rounded-2xl border border-[#cfdfd6] bg-white p-5 text-[#172e26]">
      <Form value={value} errors={errors} onChange={change => {
        if (change._tag === 'Left') return setErrors(change.left)
        setErrors([])
        setValue(change.right)
      }} />
      <div className="mt-4 flex items-baseline justify-between border-t border-[#dce5df] pt-4">
        <span>Total</span>
        <strong className="text-xl tabular-nums">${value * 18}</strong>
      </div>
    </section>
  )
}

const { configure, predicate } = morph()({ type: 'integer', minimum: 1, maximum: 6 })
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
      <button type="button" className={button} aria-label="Remove ticket" onClick={() => onChange({ _tag: 'Right', right: value - 1 })}>−</button>
      <output aria-label="Tickets" className="text-2xl font-semibold tabular-nums">{value}</output>
      <button type="button" className={button} aria-label="Add ticket" onClick={() => onChange({ _tag: 'Right', right: value + 1 })}>+</button>
    </div>
  ))
)
type Errors = NonNullable<Parameters<typeof Form>[0]['errors']>
