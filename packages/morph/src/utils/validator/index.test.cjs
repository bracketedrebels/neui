const { test } = require('node:test')
const assert = require('node:assert/strict')
const { standardValidator } = require('../../../dist/utils/validator/index.js')

test('required errors contain the unescaped parent path and the absent key', () => {
  const check = standardValidator()({
    type: 'object',
    properties: { 'a/b': { type: 'object', required: ['name'] } },
  })
  assert.deepEqual(check({ 'a/b': {} })[0][0], ['a/b', 'name'])
  assert.deepEqual(check({ 'a/b': { name: 'Ada' } }), [])
})
