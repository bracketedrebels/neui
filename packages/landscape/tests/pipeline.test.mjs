import { EMPTY, Subject, VirtualTimeScheduler, delay, finalize, map, mergeMap, of, tap } from 'rxjs'
import { expect, test, vi } from 'vitest'
import { frameLoop } from '../src/pipeline.js'

test('coalesces requests before a tick and while solving, sampling only the newest position', () => {
  const wait = new Subject()
  const run = fixture([], (state) => (state.frame.id === 1 ? wait.pipe(map(() => state)) : of(state)))
  run.tick(20)
  run.tick(35)
  run.flush()
  run.tick(50)
  run.tick(90)
  run.flush()
  expect(run.positions).toEqual([35])
  wait.next()
  wait.complete()
  run.flush()
  expect(run.positions).toEqual([35, 90])
  expect(run.report).toHaveBeenCalledTimes(2)
  run.dispose()
})

test('applies each phase in order and isolates the raw field on cache hits', () => {
  const order = []
  const frames = []
  const scheduler = new VirtualTimeScheduler()
  const run = fixture(
    [
      {
        beforeMeasure(frame) {
          frames.push(frame)
          order.push('read')
        },
        afterMeasure: map((value) => {
          order.push('first')
          return { ...value, supports: value.supports.map((s) => ({ ...s, elevation: 4, masks: [[0, 0.2]] })) }
        }),
        afterSolve: tap((value) => {
          order.push('field')
          value.fields[0].heights[0] += 5
        }),
        afterRender({ frame }) {
          order.push('present')
          expect(frame).toBe(frames.at(-1))
        },
      },
      {
        afterMeasure: (input) =>
          input.pipe(
            delay(10, scheduler),
            tap((value) => {
              expect(value.supports[0].elevation).toBe(4)
              order.push('second')
            }),
          ),
      },
    ],
    ofState,
    scheduler,
  )
  for (const i of [1, 2]) {
    run.tick(i)
    run.flush()
    expect(run.draw.mock.lastCall[0].fields[0].H[0]).toBe(8)
    expect(run.raw.H[0]).toBe(3)
  }
  expect(run.failed).not.toHaveBeenCalled()
  expect(order).toEqual(Array(2).fill(['read', 'first', 'second', 'field', 'present']).flat())
  expect(frames[0]).not.toBe(frames[1])
  run.dispose()
})

test('an empty or invalid result drops only that frame and multiple emissions cannot double draw', () => {
  const run = fixture([
    {
      afterSolve: (source) =>
        source.pipe(
          map((value) => {
            if (value.frame.id === 2) return { ...value, fields: [] }
            return value
          }),
        ),
      afterMeasure: (stream) => stream.pipe(mergeMap((value) => (value.frame.id === 1 ? EMPTY : of(value, value)))),
    },
  ])
  for (const i of [1, 2, 3]) {
    run.tick(i)
    run.flush()
  }
  expect(run.failed).toHaveBeenCalledTimes(2)
  expect(run.draw).toHaveBeenCalledTimes(1)
  expect(run.draw.mock.lastCall[0].fields[0]).not.toBe(run.raw)
  run.dispose()
})

test('replacement and disposal unsubscribe in-flight operators and suppress stale submissions', () => {
  const pending = new Subject()
  const stop = vi.fn()
  const run = fixture([{ afterMeasure: () => pending.pipe(finalize(stop)) }])
  run.tick(1)
  run.flush()
  run.cancel()
  run.tick(2)
  run.flush()
  run.tick(3)
  run.dispose()
  pending.next({})
  run.flush()
  expect(stop).toHaveBeenCalledTimes(2)
  expect(run.positions).toEqual([1, 2])
  expect(run.report).not.toHaveBeenCalled()
  expect(run.failed).not.toHaveBeenCalled()
})

test('a scene without field operators passes the same storage through', () => {
  const run = fixture([])
  run.tick(1)
  run.flush()
  expect(run.draw.mock.lastCall[0].fields[0]).toBe(run.raw)
  run.dispose()
})

function ofState(state) {
  return of(state)
}
function fixture(plugins, solve = ofState, scheduler = new VirtualTimeScheduler()) {
  const positions = []
  const raw = { x: 0, y: 0, w: 1, h: 1, H: Float32Array.of(3) }
  const draw = vi.fn((state) => ({ presentation: state, diagnostics: {} }))
  const report = vi.fn(),
    failed = vi.fn()
  let position
  const loop = frameLoop({
    scheduler,
    plugins,
    draw,
    solve,
    report,
    failed,
    moving: () => false,
    measure(before) {
      const frame = { id: positions.push(position) }
      before.forEach((plugin) => plugin.beforeMeasure(frame))
      return of({ frame, items: [{ el: {}, z: 1, L: 10 }], fields: [raw], reused: frame.id > 1 })
    },
  })
  return {
    ...loop,
    positions,
    raw,
    draw,
    report,
    failed,
    flush: () => scheduler.flush(),
    tick(value) {
      position = value
      loop.invalidate()
    },
  }
}

test('a structural edit remeasures immediately and supersedes a pending solve', () => {
  const wait = new Subject()
  const run = fixture([], state => state.frame.id === 1 ? wait.pipe(map(() => state)) : of(state))
  run.tick(10)
  run.flush()
  run.tick(20)
  run.remeasure()
  expect(run.positions).toEqual([10, 20])
  expect(run.report).toHaveBeenCalledOnce()
  wait.next()
  wait.complete()
  run.flush()
  expect(run.draw).toHaveBeenCalledOnce()
  expect(run.draw.mock.lastCall[0].frame.id).toBe(2)
  run.dispose()
})
