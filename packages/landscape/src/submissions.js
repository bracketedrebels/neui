/** Limit submitted frames per canvas. A wakeup samples the latest DOM instead of replaying old poses. */
export function submissions(queue) {
  let pending = 0
  let wake
  return {
    busy(invalidate) {
      if (pending < 2) return false
      wake = invalidate
      return true
    },
    submitted() {
      pending++
      queue.onSubmittedWorkDone().then(release, release)
    },
    dispose() {
      wake = undefined
    },
  }

  function release() {
    pending--
    const resume = wake
    wake = undefined
    resume?.()
  }
}
