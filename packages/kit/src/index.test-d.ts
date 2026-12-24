import { useChoice, useVirtualWindow } from './index.js'
import type { Option } from './index.js'

const options = [['a', 'Alpha'], ['b', 'Beta']] as const satisfies readonly Option[]
useChoice({ options, selected: ['a'], onChange: values => { const keys: ('a' | 'b')[] = values } })
// @ts-expect-error Unknown keys cannot widen the options.
useChoice({ options, selected: ['c'], onChange() {} })
const { list, probe } = useVirtualWindow<HTMLUListElement, HTMLLIElement>({ count: 100 })
const host: HTMLUListElement | null = list.current
const row: HTMLLIElement | null = probe.current
