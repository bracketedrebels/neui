import {
  EMPTY,
  Subject,
  animationFrameScheduler,
  catchError,
  defer,
  exhaustMap,
  first,
  map,
  mergeMap,
  of,
  repeat,
  takeUntil,
  tap,
  timer,
} from 'rxjs'
import { step } from './kernel.js'

/** DOM input and compilation must belong to a single browser frame. */
export function prepareGeometry(plugins) {
  const ops = plugins.filter((p) => p.beforeGeometry).map((p) => p.beforeGeometry)
  if (!ops.length) return (scene) => scene.shapes
  return (scene) => {
    let result,
      failure,
      count = 0
    const sub = of(scene)
      .pipe(...ops)
      .subscribe({
        next: (v) => {
          result = v
          count++
        },
        error: (e) => {
          failure = e
        },
      })
    sub.unsubscribe()
    if (failure) throw failure
    if (count !== 1 || result?.frame !== scene.frame || result?.shapes?.length !== scene.shapes.length)
      throw new TypeError('beforeGeometry requires one synchronous scene')
    result.shapes.forEach(({ element, kind, bounds }, i) => {
      const source = scene.shapes[i]
      if (
        element !== source.element ||
        kind !== source.kind ||
        ![bounds.left, bounds.top, bounds.width, bounds.height].every(Number.isFinite) ||
        bounds.width < 0 ||
        bounds.height < 0
      )
        throw new TypeError('Invalid semantic shape')
    })
    return result.shapes
  }
}

/** One scene, one active frame and at most one trailing animation tick. */
export function frameLoop({
  measure,
  solve,
  draw,
  report,
  failed,
  moving,
  plugins = [],
  scheduler = animationFrameScheduler,
}) {
  const requests = new Subject()
  const cancel = new Subject()
  const before = plugins.filter((p) => p.beforeMeasure)
  const after = plugins.filter((p) => p.afterRender)
  const measured = phase(plugins, 'afterMeasure', exposeSupports, applySupports)
  const solved = phase(plugins, 'afterSolve', exposeFields, applyFields)
  let dirty = false
  let immediate = false
  const frame = defer(() => immediate ? of(true) : timer(0, scheduler)).pipe(
    mergeMap((tick) => {
      dirty = immediate = false
      return measure(before, tick === true)
    }),
    ...measured,
    mergeMap(solve),
    ...solved,
    map(draw),
    tap((result) => {
      if (!result) return
      for (const plugin of after) plugin.afterRender(result.presentation)
      report(result.diagnostics)
    }),
    catchError((error) => {
      failed(error)
      return EMPTY
    }),
  )
  const subscription = requests
    .pipe(
      tap(() => {
        dirty = true
      }),
      exhaustMap(() => frame.pipe(repeat({ delay: () => (dirty || moving() ? of(0) : EMPTY) }), takeUntil(cancel))),
    )
    .subscribe()
  return {
    invalidate: () => requests.next(),
    // A structural commit invalidates the old geometry, including any pending solve.
    remeasure() {
      cancel.next()
      immediate = true
      requests.next()
    },
    cancel() {
      dirty = false
      cancel.next()
    },
    dispose() {
      subscription.unsubscribe()
      requests.complete()
      cancel.complete()
    },
  }
}

// Each operator sees one value and completion. A missing result is an error,
// and a second emission must never launch a second solve or submission.
function phase(plugins, key, expose, apply) {
  const stages = plugins.filter((p) => p[key]).flatMap((p) => [p[key], first()])
  if (!stages.length) return []
  return [
    mergeMap((state) =>
      defer(() => of(expose(state)).pipe(...stages)).pipe(
        map((value) => {
          if (value.frame !== state.frame) throw new TypeError(key + ' changed frame identity')
          return apply(state, value)
        }),
      ),
    ),
  ]
}

function exposeSupports({ frame, items }) {
  return {
    frame,
    supports: items.map((g) => ({
      element: g.el,
      elevation: g.z,
      length: g.L,
      closed: g.closed,
      properties: g.properties,
      markers: g.markers,
      masks: [],
      cuts: [],
    })),
  }
}

function applySupports(state, { supports }) {
  if (supports.length !== state.items.length) throw new TypeError('Expected one result per support')
  supports.forEach(({ element, elevation, masks, cuts }, i) => {
    const g = state.items[i]
    if (element !== g.el || !Number.isFinite(elevation)) throw new TypeError('Invalid support')
    if (![...masks, ...cuts].every(([a, b]) => a >= 0 && a <= b && b <= 1)) throw new RangeError('Invalid interval')
    g.z = elevation
    g.masks = masks
    g.cuts = cuts
  })
  return state
}

function exposeFields({ frame, fields, reused }) {
  // Never expose cached solver storage to an operator, including on the first frame.
  return {
    frame,
    reused,
    step,
    fields: fields.map(({ x, y, w, h, H }) => ({
      x,
      y,
      width: w,
      height: h,
      heights: H.slice(),
    })),
  }
}

function applyFields(state, { fields }) {
  if (fields.length !== state.fields.length) throw new TypeError('Expected one result per field')
  state.fields = state.fields.map((box, i) => {
    const { heights, x, y, width, height } = fields[i]
    if (
      x !== box.x ||
      y !== box.y ||
      width !== box.w ||
      height !== box.h ||
      !(heights instanceof Float32Array) ||
      heights.length !== box.H.length
    )
      throw new TypeError('Invalid field')
    return { ...box, H: heights }
  })
  return state
}
