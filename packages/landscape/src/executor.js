import WorkerClass from './worker.js?worker&inline'
import { createPool } from './pool.mjs'
import { solve } from './kernel.js'
export function executor() {
  let pool
  try {
    pool = createPool(() => new WorkerClass(), { max: 2, warm: 2 })
  } catch {}
  return {
    async run(input) {
      if (pool)
        try {
          return (await pool.run('zone', input)).value
        } catch (e) {
          console.warn(e)
          pool.dispose()
          pool = null
        }
      return solve(input)
    },
    get threads() {
      return pool?.stats().size || 0
    },
    dispose() {
      pool?.dispose()
    },
  }
}
