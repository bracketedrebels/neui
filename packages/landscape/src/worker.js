import { serve } from './pool.mjs'
import { solve } from './kernel.js'
serve({
  zone(input) {
    const value = solve(input)
    return { value, transfer: [value.H.buffer] }
  },
})
