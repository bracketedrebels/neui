import { expect, test, vi } from 'vitest'
import { submissions } from '../src/submissions.js'

test('two submissions per canvas coalesce waiting renders and recover on rejection', async () => {
  const a = Promise.withResolvers()
  const b = Promise.withResolvers()
  const waiting = [a.promise, b.promise]
  const queue = { onSubmittedWorkDone: () => waiting.shift() }
  const first = submissions(queue)
  const other = submissions(queue)
  const old = vi.fn(), latest = vi.fn()
  first.submitted()
  expect(first.busy(old)).toBe(false)
  first.submitted()
  expect(first.busy(old)).toBe(true)
  expect(first.busy(latest)).toBe(true)
  expect(other.busy(old)).toBe(false)
  a.reject(Error('device lost'))
  await Promise.resolve()
  expect(first.busy(old)).toBe(false)
  expect(latest).toHaveBeenCalledOnce()
  b.resolve()
  await Promise.resolve()
  expect(latest).toHaveBeenCalledOnce()
  expect(old).not.toHaveBeenCalled()
})

test('disposal removes pending wakeups', async () => {
  const submit = Promise.withResolvers()
  const track = submissions({ onSubmittedWorkDone: () => submit.promise })
  track.submitted()
  track.submitted()
  const wake = vi.fn()
  expect(track.busy(wake)).toBe(true)
  track.dispose()
  submit.resolve()
  await Promise.resolve()
  expect(wake).not.toHaveBeenCalled()
})
