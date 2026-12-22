import assert from 'node:assert/strict'
import { test } from 'node:test'
import { traversal } from '@neui-tools/json-schema'

test('define checks candidates and preserves valid falsy values', () => {
  const { define } = traversal((schema) => (value) => (schema === false || value !== 0 ? ['rejected'] : []))
  assert.equal(define({ default: 10, enum: [1, 0] }), 0)
  assert.equal(define(false), undefined)
  assert.equal(traversal(() => () => []).define(true), null)
})

test('resolve selects branches per value and reuses the resolved model', () => {
  const { resolve } = traversal(
    ({ type }) =>
      (value) =>
        typeof value === type ? [] : [{ type }]
  )
  const select = resolve({ oneOf: [{ type: 'string' }, { type: 'number' }] })
  const first = select(1)
  assert.deepEqual(first.branches, ['oneOf:1'])
  assert.equal(first.model.type, 'number')
  assert.equal(select(2).model, first.model)
  assert.deepEqual(select('x').branches, ['oneOf:0'])
  assert.throws(() => select(null), /oneOf/)
})

test('traversal requires a validator', () => {
  assert.throws(() => traversal(), TypeError)
})
