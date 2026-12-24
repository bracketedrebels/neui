import { expectTypeOf } from 'vitest'
import { ChoicePicker, OptionRow, RadioField } from './picker.js'
import type { Option } from '@neui-tools/kit'

const options = [['a', 'Alpha'], ['b', 'Beta', 'Unavailable', true]] as const satisfies readonly Option[]
const shared = { options, label: 'Focus', name: 'focus' }

;<ChoicePicker {...shared} selected={['a']} onChange={keys => expectTypeOf(keys).toEqualTypeOf<('a' | 'b')[]>()} />
;<RadioField {...shared} value={null} onChange={key => expectTypeOf(key).toEqualTypeOf<'a' | 'b'>()} />
;<OptionRow option={options[0]} selected onChoose={key => expectTypeOf(key).toEqualTypeOf<'a'>()} />

// @ts-expect-error Selection is constrained by the literal option keys.
;<ChoicePicker {...shared} selected={['z']} onChange={() => {}} />
// @ts-expect-error A radio group has one selected value.
;<RadioField {...shared} value={['b']} onChange={() => {}} />
