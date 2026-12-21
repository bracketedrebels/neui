// One coordinator per JS realm. Workers use a fixed, build-time handler table.
export function createPool(
  factory,
  {
    max = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 3) - 1)),
    warm = 1,
    idleMs = 15000,
    queueLimit = 128,
    timeout = 30000,
  } = {},
) {
  if (
    ![max, warm, idleMs, queueLimit, timeout].every(Number.isSafeInteger) ||
    max < 1 ||
    warm < 0 ||
    warm > max ||
    idleMs < 0 ||
    timeout < 1 ||
    queueLimit < 1
  )
    throw RangeError('Invalid pool options')
  const slots = new Set(),
    queue = []
  let closed = false,
    seq = 0,
    creations = 0
  function remove(s) {
    clearTimeout(s.timer)
    slots.delete(s)
    s.w.terminate()
  }
  function park(s) {
    clearTimeout(s.timer)
    if (slots.size > warm)
      s.timer = setTimeout(() => {
        if (!s.job && slots.size > warm) remove(s)
      }, idleMs)
  }
  function fail(s, error) {
    if (!slots.has(s)) return
    remove(s)
    s.job?.reject(error)
    pump()
  }
  function spawn() {
    const w = factory(),
      s = { w, id: ++creations, job: null, timer: null }
    slots.add(s)
    w.onmessage = ({ data }) => {
      const j = s.job
      if (!j || data?.id !== j.id) return
      s.job = null
      if (data.error != null) j.reject(new Error(data.error))
      else j.resolve({ value: data.value, worker: s.id })
      park(s)
      pump()
    }
    w.onerror = (e) => {
      e.preventDefault()
      fail(s, new Error(e.message || 'Worker failed to load'))
    }
    w.onmessageerror = () => fail(s, new Error('Worker message could not be decoded'))
    park(s)
    return s
  }
  function pump() {
    while (!closed && queue.length) {
      let s = Array.from(slots).find((x) => !x.job)
      if (!s && slots.size === max) return
      try {
        s ??= spawn()
      } catch (e) {
        queue.splice(0).forEach((j) => j.reject(e))
        return
      }
      const j = queue.shift()
      s.job = j
      clearTimeout(s.timer)
      s.timer = setTimeout(() => fail(s, new Error('Worker timed out')), timeout)
      try {
        s.w.postMessage({ id: j.id, name: j.name, data: j.data }, j.transfer)
      } catch (e) {
        s.job = null
        j.reject(e)
        park(s)
      }
    }
  }
  function run(name, data, { transfer = [], key } = {}) {
    return new Promise((resolve, reject) => {
      if (closed) throw Error('Pool disposed')
      if (key !== undefined) {
        const i = queue.findIndex((j) => j.name === name && j.key === key)
        if (i >= 0) queue.splice(i, 1)[0].reject(new DOMException('Superseded', 'AbortError'))
      }
      if (queue.length >= queueLimit) throw Error('Worker queue full')
      queue.push({ id: ++seq, name, data, key, transfer, resolve, reject })
      pump()
    })
  }
  function dispose() {
    closed = true
    const err = new DOMException('Pool disposed', 'AbortError')
    queue.splice(0).forEach((j) => j.reject(err))
    for (const s of slots) {
      s.job?.reject(err)
      remove(s)
    }
  }
  try {
    while (slots.size < warm) spawn()
  } catch (e) {
    dispose()
    throw e
  }
  return {
    run,
    dispose,
    stats: () => ({
      created: creations,
      size: slots.size,
      max,
      busy: [...slots].filter((s) => s.job).length,
      queued: queue.length,
      closed,
    }),
  }
}

export function sharedPool(factory, options) {
  const key = Symbol.for('neui.worker-pool.v1')
  let pool = globalThis[key]
  if (!pool || pool.stats().closed) globalThis[key] = pool = createPool(factory, options)
  return pool
}

export function serve(handlers) {
  self.onmessage = async ({ data: { id, name, data } }) => {
    try {
      if (!Object.hasOwn(handlers, name)) throw Error('Unknown task: ' + name)
      const { value, transfer = [] } = await handlers[name](data)
      self.postMessage({ id, value }, transfer)
    } catch (error) {
      self.postMessage({ id, error: String(error) })
    }
  }
}
