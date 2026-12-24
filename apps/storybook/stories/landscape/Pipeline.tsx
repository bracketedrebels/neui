import { mountLandscape } from '@neui-tools/landscape'
import type { LandscapePlugin } from '@neui-tools/landscape'
import { useEffect, useRef } from 'react'
import { map, tap } from 'rxjs'

/** Change the original arc and the solved surface independently on a single scene. */
export function Pipeline() {
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const cut = useRef<HTMLInputElement>(null)
  const gain = useRef<HTMLInputElement>(null)
  const status = useRef<HTMLOutputElement>(null)
  const scene = useRef<ReturnType<typeof mountLandscape> | null>(null)
  const update = () => scene.current?.invalidate()
  useEffect(() => {
    let length = 0
    let scale = 1
    const plugin: LandscapePlugin = {
      beforeMeasure() {
        length = cut.current!.valueAsNumber
        scale = gain.current!.valueAsNumber
      },
      afterMeasure: map((value) => ({
        ...value,
        supports: value.supports.map((s) => ({
          ...s,
          gaps: [...s.gaps, [0.1, 0.1 + length / 100] as const],
        })),
      })),
      afterSolve: tap(({ fields }) => {
        for (const { heights } of fields) {
          for (let i = 0; i < heights.length; i++) heights[i] *= scale
        }
      }),
      afterRender({ renderer, reused }) {
        status.current!.value = [
          renderer,
          length + '% cut',
          scale + '× height',
          reused ? 'Field reused' : 'Field solved',
        ].join(' · ')
      },
    }
    const mounted = mountLandscape(root.current!, { canvas: canvas.current!, plugins: [plugin] })
    scene.current = mounted
    return () => {
      scene.current = null
      mounted.dispose()
    }
  }, [])

  return (
    <section className="ls-lesson" aria-label="Frame pipeline">
      <div className="ls-views ls-showcase">
        <div className="ls-stage" ref={root}>
          <div
            className="ls ls-gap ls-gap-at-[65%] ls-gap-len-[6%] ls-elevation-[6] ls-width-[12px]"
            style={{ width: '62%', height: '48%', borderRadius: '48px' }}
          />
        </div>
        <canvas ref={canvas} aria-hidden="true" />
      </div>
      <div className="ls-fields">
        <label>
          Extra cut (%)
          <input type="range" min="0" max="35" defaultValue="12" ref={cut} onInput={update} />
        </label>
        <label>
          Height multiplier
          <input type="range" min="0" max="1.5" step=".1" defaultValue="1" ref={gain} onInput={update} />
        </label>
      </div>
      <output ref={status}>Preparing relief</output>
      <p>Change the cut to solve a new contour. Adjust the height to reuse the solution before lighting.</p>
    </section>
  )
}
