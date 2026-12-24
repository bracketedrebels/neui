import { delay, map } from 'rxjs'
import { mountLandscape } from '../index.js'
import type { LandscapePlugin, SolvedFrame } from '../index.js'

const plugin: LandscapePlugin = {
  beforeMeasure: (_, origin) => ({ ...origin, top: 0 }),
  afterMeasure: map((scene) => ({
    ...scene,
    supports: scene.supports.map((s) => ({ ...s, elevation: s.elevation * 2 })),
  })),
  afterSolve: delay(1),
  afterRender({ frame }) {
    frame.canvas.getBoundingClientRect()
  },
}
mountLandscape(document.body, { plugins: [plugin] })

// @ts-expect-error DOM sampling cannot await a promise
plugin.beforeMeasure = async (_, origin) => origin
// @ts-expect-error solved tiles do not exist at measurement
plugin.afterMeasure = map((value: SolvedFrame) => value)
// @ts-expect-error presentation must be synchronous
plugin.afterRender = async () => {}
// @ts-expect-error one operator processes a whole scene
plugin.afterSolve = map((value) => value.fields[0])
