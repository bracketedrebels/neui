import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { mountLandscape } from '@neui-tools/landscape'
import './landscape.css'

/** Cuts a cubic at arc-length offsets and measures independent SVG path updates. */
export function GapDemo() {
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const source = useRef<HTMLElement>(null)
  const frames = useRef(0)
  const [count, setCount] = useState(1)
  const [start, setStart] = useState(38)
  const [length, setLength] = useState(24)
  const [running, run] = useState(false)
  const [report, reportRun] = useState('')
  const path = count === 1 ? single : count === 2 ? pair : small
  const [mode, setMode] = useState('Interval')
  const [at, setAt] = useState(0)
  const [span, setSpan] = useState(100)
  const interval = mode !== 'Rewrite SVG'
  const d = interval ? path(0, 0) : path(start, length)
  const marker = !interval
    ? 'ls'
    : mode === 'Three gaps'
      ? 'ls ls-gap ls-gap-2 ls-gap-2-at-[40%] ls-gap-2-len-[10%] ls-gap-3 ls-gap-3-at-[70%] ls-gap-3-len-[10%]'
      : 'ls ls-gap'
  const style = {
    ...(mode === 'Cut' && { '--ls-gap-mode': 'cut' }),
    '--ls-lamp-1-at': at + '%',
    '--ls-lamp-1-len': span + '%',
    ...(interval && { '--ls-gap-at': start + '%', '--ls-gap-len': length + '%' }),
  } as CSSProperties
  const snippet = interval
    ? marker +
      '\n' +
      Object.entries(style)
        .map(([k, v]) => k + ': ' + v + ';')
        .join('\n')
    : d

  useEffect(() => {
    const root = host.current!
    const layer = canvas.current!
    let scene: ReturnType<typeof mountLandscape> | undefined
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        scene ??= mountLandscape(root, {
          canvas: layer,
          onFrame: ({ renderer, reused }) => {
            if (renderer !== layer.dataset.renderer) layer.dataset.renderer = renderer
            if (reused === false) frames.current++
          },
        })
      } else {
        scene?.dispose()
        scene = undefined
        run(false)
      }
    })
    observer.observe(root)
    return () => {
      observer.disconnect()
      scene?.dispose()
    }
  }, [])

  useEffect(() => {
    if (!running) return
    const paths = Array.from(host.current!.querySelectorAll('path'))
    const code = source.current!
    const begin = performance.now()
    const period = 3000
    let sample = 0,
      initial = 0,
      ticks = 0,
      last = 0,
      id = 0
    const stop = () => run(false)
    const interrupt = () => {
      reportRun('')
      stop()
    }
    const tick = () => {
      const now = performance.now()
      const elapsed = now - begin
      if (elapsed >= 1000 && !sample) {
        sample = now
        initial = frames.current
      }
      if (sample && (now - last >= 500 || now - sample >= 6000) && ticks) {
        const rate = (n: number) => ((1000 * n) / (now - sample)).toFixed(1)
        reportRun(
          `${canvas.current!.dataset.renderer} · Page ${rate(ticks)} FPS · Landscape ${rate(frames.current - initial)} FPS`,
        )
        last = now
        if (now - sample >= 6000) return stop()
      }
      if (sample) ticks++
      paths.forEach((node, i) => {
        // Hold a single stroke for 100 ms so the gap closes between cycles.
        const position = (elapsed / period + i / count) % 1
        const phase = position * 2 * Math.PI
        const joined = position * period < 100
        const size = joined ? 0 : (length * (1 - Math.cos(phase))) / 2
        const at = (100 - size) * (0.5 + 0.45 * Math.sin(phase))
        if (interval) {
          node.style.setProperty('--ls-gap-at', at + '%')
          node.style.setProperty('--ls-gap-len', size + '%')
        } else node.setAttribute('d', path(at, size))
      })
      if (code.closest('details')?.open)
        code.textContent = interval ? marker + '\n' + paths[0].style.cssText : paths[0].getAttribute('d')
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    document.addEventListener('visibilitychange', interrupt)
    return () => {
      document.removeEventListener('visibilitychange', interrupt)
      cancelAnimationFrame(id)
      paths.forEach((node) => {
        if (interval) {
          node.style.setProperty('--ls-gap-at', start + '%')
          node.style.setProperty('--ls-gap-len', length + '%')
        } else node.setAttribute('d', d)
      })
      code.textContent = snippet
    }
  }, [running, count, length, path, d, interval, start, snippet, marker])

  return (
    <section className="ls-lesson" data-example="gap-motion" aria-label="Moving gap">
      <div className="ls-views ls-showcase">
        <div className="ls-stage" ref={host}>
          <svg viewBox="0 0 400 180" fill="none" aria-hidden="true">
            {Array.from({ length: count }, (_, i) => (
              <path
                key={i}
                className={marker}
                style={style}
                d={d}
                transform={
                  count === 1
                    ? undefined
                    : count === 2
                      ? `translate(100 ${90 * i})`
                      : `translate(${(i % 8) * 50} ${((Math.floor(i / 8) + 0.5) * 1440) / count - 11.25})`
                }
              />
            ))}
          </svg>
        </div>
        <canvas ref={canvas} aria-hidden="true" />
      </div>
      <div className="ls-note">
        Move the first cut or slide the lamp through it. In interval mode the lamp keeps its original position.
      </div>
      <div className="ls-switch">
        <label>
          Geometry{' '}
          <select
            aria-label="Geometry"
            value={mode}
            disabled={running}
            onChange={(e) => {
              const next = e.target.value
              setMode(next)
              reportRun('')
              if (next === 'Three gaps') {
                setStart(10)
                setLength(10)
                setAt(35)
                setSpan(20)
              }
            }}
          >
            <option>Interval</option>
            <option>Cut</option>
            <option>Three gaps</option>
            <option>Rewrite SVG</option>
          </select>
        </label>
      </div>
      <div className="ls-fields">
        <label>
          <span>
            Gap start <output>{start}%</output>
          </span>
          <input
            type="range"
            aria-label="Gap start"
            value={start}
            disabled={running}
            onChange={(e) => {
              setStart(+e.target.value)
              reportRun('')
            }}
          />
        </label>
        <label>
          <span>
            Gap length <output>{length}%</output>
          </span>
          <input
            type="range"
            aria-label="Gap length"
            value={length}
            disabled={running}
            onChange={(e) => {
              setLength(+e.target.value)
              reportRun('')
            }}
          />
        </label>
        <label>
          <span>
            Lamp start <output>{at}%</output>
          </span>
          <input
            type="range"
            aria-label="Lamp start"
            disabled={running}
            value={at}
            onChange={(e) => {
              setAt(+e.target.value)
              reportRun('')
            }}
          />
        </label>
        <label>
          <span>
            Lamp length <output>{span}%</output>
          </span>
          <input
            type="range"
            aria-label="Lamp length"
            disabled={running}
            value={span}
            onChange={(e) => {
              setSpan(+e.target.value)
              reportRun('')
            }}
          />
        </label>
      </div>
      <div className="ls-switch">
        <label>
          Curves{' '}
          <select
            aria-label="Curves"
            value={count}
            disabled={running}
            onChange={(e) => {
              setCount(+e.target.value)
              reportRun('')
            }}
          >
            <option>1</option>
            <option>2</option>
            <option>32</option>
            <option>64</option>
          </select>
        </label>
        <button
          disabled={!length}
          onClick={() => {
            reportRun('')
            run(!running)
          }}
        >
          {running ? 'Stop' : 'Run · 7 s'}
        </button>
      </div>
      <output className="ls-rate">{running && !report ? 'Warming up…' : report}</output>
      <div className="ls-foot">
        <details>
          <summary>{interval ? 'Live CSS' : 'Live SVG'} · first curve</summary>
          <pre>
            <code ref={source}>{snippet}</code>
          </pre>
        </details>
        <button
          disabled={running}
          onClick={() => {
            setCount(1)
            setMode('Interval')
            setAt(0)
            setSpan(100)
            setStart(38)
            setLength(24)
            reportRun('')
          }}
        >
          Reset
        </button>
      </div>
    </section>
  )
}

type Point = [number, number]
const mix = ([x, y]: Point, [u, v]: Point, t: number): Point => [x + t * (u - x), y + t * (v - y)]

// De Casteljau subdivision preserves the cubic on both sides of the gap.
function split(t: number) {
  const a: Point = [24, 118],
    b: Point = [124, -52],
    c: Point = [276, 232],
    d: Point = [376, 62]
  const ab = mix(a, b, t),
    bc = mix(b, c, t),
    cd = mix(c, d, t)
  const left = mix(ab, bc, t),
    right = mix(bc, cd, t)
  const point = mix(left, right, t)
  return { left: [a, ab, left, point], right: [point, right, cd, d], point }
}

// Only the length-to-parameter lookup is sampled. The emitted path remains cubic.
const steps = 512
const distances = new Float64Array(steps + 1)
let previous = split(0).point
for (let i = 1; i <= steps; i++) {
  const point = split(i / steps).point
  distances[i] = distances[i - 1] + Math.hypot(point[0] - previous[0], point[1] - previous[1])
  previous = point
}

function parameter(percent: number) {
  const target = (distances[steps] * percent) / 100
  let low = 0,
    high = steps
  while (high - low > 1) {
    const mid = (low + high) >> 1
    if (distances[mid] < target) low = mid
    else high = mid
  }
  return (low + (target - distances[low]) / (distances[high] - distances[low])) / steps
}

function cut(scale: number) {
  const point = ([x, y]: Point) => `${+(x * scale).toFixed(3)} ${+(y * scale).toFixed(3)}`
  const cubic = ([a, b, c, d]: Point[]) => `M${point(a)} C${point(b)} ${point(c)} ${point(d)}`
  const whole = cubic(split(0).right)
  return (start: number, length: number) => {
    if (!length || start >= 100) return whole
    const end = start + length
    return (start ? cubic(split(parameter(start)).left) : '') + (end < 100 ? cubic(split(parameter(end)).right) : '')
  }
}

const single = cut(1)
const pair = cut(0.5)
const small = cut(1 / 8)
