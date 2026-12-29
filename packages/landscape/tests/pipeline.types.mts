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

mountLandscape(document.body, {
  scrollTimeline: true,
  plugins: [{
    beforeMeasure({ reference }) {
      if (!reference) return
      const x: number = reference.measured.x
      // @ts-expect-error a frame snapshot cannot be edited by plugins
      reference.measured.y = x
    },
    beforeGeometry: map(scene => {
      const span = scene.shapes[0]?.spans?.y
      if (span) {
        const speed: number = span.speed
        // @ts-expect-error plugins must replace the span
        span.start += speed
      }
      const attachment = scene.shapes[0]?.attachment
      // @ts-expect-error reference coefficients use physical axes
      if (attachment) attachment.block
      return scene
    }),
  }],
})
