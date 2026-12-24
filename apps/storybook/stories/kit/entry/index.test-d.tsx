import { EmailField, NumberField, SequenceField, TagField, TextField } from './index.js'
import type { TagFieldProps } from './index.js'

const tags: TagFieldProps = {
  label: 'Labels', tags: ['red', 'green'] as const, draft: '',
  onChange(values, draft) { values.push(draft.trim()) },
}

;<TagField {...tags} />
;<TextField label="Name" value="Taylor" readOnly />
;<TextField label="Name" type="text" value="Taylor" onChange={value => value.trim()} />
// @ts-expect-error An editable field needs a callback.
;<TextField label="Name" value="Taylor" />
// @ts-expect-error Numeric drafts use a separate scale contract.
;<TextField label="Size" type="number" value="2" onChange={() => {}} />
// @ts-expect-error Tags are unique strings, not numeric positions.
;<TagField {...tags} tags={[1]} />
;<NumberField label="Size" draft="2" applied={2} min={1} max={10}
  onChange={(draft, applied) => draft.trim() + applied.toFixed()} />
// @ts-expect-error The current text and last valid address are independent.
;<EmailField value="a@" onChange={() => {}} />
;<SequenceField label="Order" steps={[{ id: '1', value: 'blue' }]} options={[[ 'blue', 'Blue' ]] as const}
  onChange={steps => steps.map(step => step.value)} />
// @ts-expect-error The order may contain only values supplied by the catalogue.
;<SequenceField label="Order" steps={[{ id: '1', value: 'red' }]} options={[[ 'blue', 'Blue' ]] as const} onChange={() => {}} />
