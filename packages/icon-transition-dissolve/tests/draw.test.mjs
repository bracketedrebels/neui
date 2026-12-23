import { test, expect, vi } from 'vitest'
import { dissolve } from '../index.js'

test('clips complementary stable tile sets and balances state', () => {
  const ctx = { save: vi.fn(), restore: vi.fn(), clip: vi.fn(), beginPath: vi.fn(), rect: vi.fn() }
  const from = vi.fn(() => expect(ctx.rect).toHaveBeenCalledTimes(108))
  const to = vi.fn()
  dissolve({ ctx, from, to, progress: 0.25 })
  expect(from).toHaveBeenCalledOnce()
  expect(to).toHaveBeenCalledOnce()
  expect(new Set(ctx.rect.mock.calls.map((args) => args.join(','))).size).toBe(144)
  expect(ctx.restore).toHaveBeenCalledTimes(2)
})
