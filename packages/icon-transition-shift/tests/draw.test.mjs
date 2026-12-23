import { test, expect } from 'vitest'
import { shift } from '../index.js'

test('incoming shape follows outgoing shape with one viewport between them', () => {
  let x = 0
  const ctx = {
    save() {},
    restore() {
      x = 0
    },
    translate(dx) {
      x += dx
    },
  }
  const offsets = []
  shift({ ctx, from: () => offsets.push(x), to: () => offsets.push(x), progress: 0.25 })
  expect(offsets).toEqual([6, -18])
  expect(x).toBe(0)
})
