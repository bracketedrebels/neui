import { traversal } from '@neui-tools/json-schema'
import create from '@neui-tools/morph'
import { branching, drafts } from './index.js'

const { configure, validate } = create()({ oneOf: [{ type: 'string' }, { type: 'number' }] })
const { resolve } = traversal(validate)
configure(branching(resolve))
configure(branching(resolve), drafts())
// @ts-expect-error A validator does not resolve a branch.
branching(validate)
