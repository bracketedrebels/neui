const { test } = require('node:test')
const assert = require('node:assert/strict')
const api = require('../dist/index.js')

test('the public entry point exposes only form functions', () => {
  const functions = [
    'default',
    'validate',
    'logger',
    'fabricate',
    'module',
    'pathEq',
    'pathLike',
    'pathStarts',
    'modelOfType',
    'ofValue',
    'and',
    'or',
    'not',
  ]
  assert.deepEqual(Object.keys(api).filter(key => key !== '__esModule').sort(), functions.sort())
  functions.forEach(name => assert.equal(typeof api[name], 'function'))
})
