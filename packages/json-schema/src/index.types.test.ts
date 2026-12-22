import { traversal } from '@neui-tools/json-schema'
import type { Validator } from '@neui-tools/json-schema'

declare const validate: Validator<readonly { message: string }[]>
const { define, resolve } = traversal(validate)
const result: 'a' | 'b' | undefined = define({ enum: ['a', 'b'] })
const missing: undefined = define(false)
const route: string[] = resolve({ type: 'string' })('text').branches
// @ts-expect-error A validator must be provided.
traversal()
// @ts-expect-error The validator returns a collection of issues.
traversal(() => () => true)
// @ts-expect-error An integer schema cannot initialize a string.
const invalid: string | undefined = define({ type: 'integer' })
