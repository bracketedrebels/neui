import { mountLandscape } from '@neui-tools/landscape'
import type { LandscapePlugin } from '@neui-tools/landscape'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { tap } from 'rxjs'
import './landscape.css'

/** Plot the actual membrane height along the centreline of a variable opening. */
export function RingSpan() {
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const plot = useRef<SVGPathElement>(null)
  const height = useRef<HTMLOutputElement>(null)
  const [gap, setGap] = useState(0)
  const [sag, setSag] = useState(10)

  useEffect(() => {
    const root = stage.current!
    const plugin: LandscapePlugin = {
      afterSolve: tap(({ fields, step }) => {
        const { width, height: h } = root.getBoundingClientRect()
        const field = fields[0]
        const row = field ? Math.round(h / (2 * step)) - field.y : 0
        const sample = (x: number) => {
          if (!field) return 0
          const col = Math.round(x / step) - field.x
          if (col < 0 || col >= field.width) return 0
          return field.heights[row * field.width + col] ?? 0
        }
        const points = []
        for (let x = 0; x <= width; x += step) points.push((x / width) * 400 + ',' + (42 - sample(x) * 4))
        plot.current?.setAttribute('d', 'M' + points.join(' L'))
        if (height.current) height.current.value = sample(width / 2).toFixed(2) + ' px'
      }),
    }
    const scene = mountLandscape(root, { canvas: canvas.current!, plugins: [plugin] })
    return () => scene.dispose()
  }, [])

  return (
    <section className="ls-lesson" aria-label="Ring tension">
      <div className="ls-views ls-showcase">
        <div ref={stage} className="ls-stage" style={{ '--ls-sag': sag, height: 300 } as CSSProperties}>
          <svg
            viewBox="0 0 240 240"
            fill="none"
            style={{ position: 'absolute', inset: 0, margin: 'auto', width: 'min(100%, 300px)', height: '100%' }}
            aria-hidden="true"
          >
            <path
              d="M200 120 A80 80 0 1 1 40 120 A80 80 0 1 1 200 120 Z"
              className="ls ls-gap"
              style={
                {
                  '--ls-gap-at': 100 - gap / 2 + '%',
                  '--ls-gap-len': gap + '%',
                  '--ls-elevation': 8,
                  '--ls-width': '6px',
                  '--ls-edge': '0%',
                  '--ls-bevel': '0px',
                } as CSSProperties
              }
            />
          </svg>
        </div>
        <canvas ref={canvas} aria-hidden="true" />
      </div>
      <svg viewBox="0 0 400 50" preserveAspectRatio="none" style={{ width: '100%', height: 70 }} aria-hidden="true">
        <path d="M0 42 H400 M200 4 V47" stroke="#90a59e" strokeDasharray="3 3" />
        <path ref={plot} stroke="#11795f" strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="ls-foot">
        Centre height <output ref={height} aria-label="Centre height" />
      </div>
      <div className="ls-fields">
        <label>
          <span>
            Opening <output>{gap}%</output>
          </span>
          <input type="range" aria-label="Opening" value={gap} onChange={(e) => setGap(+e.target.value)} />
        </label>
        <label>
          <span>
            --ls-sag <output>{sag}</output>
          </span>
          <input
            type="range"
            aria-label="Exterior load"
            max="35"
            value={sag}
            onChange={(e) => setSag(+e.target.value)}
          />
        </label>
      </div>
    </section>
  )
}
