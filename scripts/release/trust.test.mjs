import assert from 'node:assert/strict'
import test from 'node:test'
import { classify, selectPackages } from './trust.mjs'

test('limit writes to known first releases and deduplicate', () => {
  assert.deepEqual(selectPackages(new Set(['neuicli']), { assets: [{ name: 'neuicli', manual: true }] }), ['neuicli'])
  const name = '@neui-tools/demo'
  const entry = { name, manual: true }
  const known = new Set([name])
  assert.deepEqual(selectPackages(known, { assets: [entry, entry, { name: 'other' }] }), [name])
  assert.throws(() => selectPackages(known, { assets: [{ ...entry, name: '@neui-tools/unknown' }] }))
})

test('only an empty npm list permits creation', () => {
  const entry = {
    type: 'github',
    repository: 'bracketedrebels/neui',
    file: 'release.yml',
    permissions: ['createPackage'],
  }
  const json = JSON.stringify(entry)
  assert.equal(classify(json), 'configured')
  assert.equal(classify(''), 'missing')
  assert.equal(classify('[]'), 'missing')
  for (const override of [
    { environment: 'prod' },
    { file: 'other.yml' },
    { permissions: [] },
    { repository: 'another/repo' },
  ])
    assert.equal(classify(JSON.stringify({ ...entry, ...override })), 'review')
  assert.equal(classify(json + '\n' + json), 'review')
  assert.equal(classify('unknown'), 'review')
})
