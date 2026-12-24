import { memo, useCallback, useEffect, useRef, useState } from 'react'
import type { Frame } from '@neui-tools/landscape'
import { mountLandscape } from '@neui-tools/landscape'
import './benchmark.css'

/** Standalone, repeatable stress test of the public CSS and frame APIs. */
export function Benchmark() {
  const [count, setCount] = useState(32)
  const [preset, setPreset] = useState('Mixed')
  const [deform, setDeform] = useState(true)
  const [gl, setGL] = useState(false)
  const [seed, setSeed] = useState(newSeed)
  const [running, setRunning] = useState(false)
  const [stats, setStats] = useState<Sample>(empty)
  const [history, setHistory] = useState<Sample[]>([])
  const settings = { count, preset, deform, gl, seed }
  const done = useCallback((result: Sample) => {
    setRunning(false)
    setStats(result)
    if (result.status === 'Complete') setHistory((old) => [result, ...old].slice(0, 4))
  }, [])
  const start = (shuffle: boolean) => {
    if (shuffle) setSeed(newSeed())
    setStats(empty)
    setRunning(true)
  }
  return (
    <main className="ls-bench">
      <header>
        <h1>Motion benchmark</h1>
        <span>{stats.renderer || (stats.status === 'Preparing scene' ? 'Preparing' : 'Unavailable')}</span>
      </header>
      <fieldset disabled={running}>
        <label>
          Elements
          <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {[32, 64, 128, 256, 512, 1024].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Shape
          <select value={preset} onChange={(e) => setPreset(e.target.value)}>
            {['Mixed', ...Object.keys(shapes)].map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Renderer
          <select value={gl ? 'WebGL 2' : 'Auto'} onChange={(e) => setGL(e.target.value === 'WebGL 2')}>
            <option>Auto</option>
            <option>WebGL 2</option>
          </select>
        </label>
        <label className="ls-deform">
          <input type="checkbox" checked={deform} onChange={(e) => setDeform(e.target.checked)} />
          Vary size and elevation
        </label>
        <span>{count * 2} lights</span>
      </fieldset>
      <Stage key={String(gl)} {...settings} running={running} update={setStats} finish={done} />
      <div className="ls-meter">
        <div>
          Page FPS<strong>{stats.page ?? '—'}</strong>
        </div>
        <div>
          Scene FPS<strong>{stats.scene ?? '—'}</strong>
        </div>
        <div>
          Frame p95<strong>{stats.p95 == null ? '—' : stats.p95 + ' ms'}</strong>
        </div>
      </div>
      <div className="ls-bench-status">
        <span role="status">{stats.status}</span>
        <span>Seed {seed}</span>
      </div>
      {stats.status === 'Complete' && stats.p95 == null && <p>Too few frame intervals for p95. Try fewer elements.</p>}
      <div className="ls-actions">
        {running ? (
          <button onClick={() => done({ ...stats, status: 'Stopped' })}>Stop</button>
        ) : (
          <>
            <button disabled={!stats.renderer} onClick={() => start(true)}>
              Run 10 s
            </button>
            <button disabled={!stats.renderer} onClick={() => start(false)}>
              Replay seed
            </button>
          </>
        )}
      </div>
      {history.length > 0 && (
        <section>
          <h2>Recent runs</h2>
          {history.map((item, index) => (
            <p key={index}>
              <b>
                {item.renderer} · {item.scene} scene FPS
              </b>{' '}
              · {item.page} page FPS · {item.p95 ?? '—'} ms p95
              <br />
              {item.label}
            </p>
          ))}
        </section>
      )}
      <details>
        <summary>How to compare</summary>
        <p>
          Run starts a new random layout. Change the renderer or deformation setting and replay the seed at the same
          screen size. Auto may already be using WebGL 2.
        </p>
        <p>
          After a one-second warm-up, Page counts animation callbacks and Scene counts Landscape frame submissions for
          ten seconds. Frame p95 is the 95th percentile of intervals between submissions. These figures include browser
          and solver work and do not measure GPU execution time.
        </p>
      </details>
    </main>
  )
}

type Sample = {
  status: string
  renderer?: string
  page?: string
  scene?: string
  p95?: number
  label?: string
}
type Settings = { count: number; preset: string; deform: boolean; gl: boolean; seed: number }
type Props = Settings & { running: boolean; update(sample: Sample): void; finish(sample: Sample): void }

const empty = { status: 'Preparing scene' }
const shapes: Record<string, string> = {
  Bézier: 'M1 17 C3 -12 21 36 23 7 C19 22 5 2 1 17 Z',
  Circle: 'M2 12 A10 10 0 1 0 22 12 A10 10 0 1 0 2 12 Z',
  Square: 'M3 3 H21 V21 H3 Z',
  Star: 'M12 1 L15 8 23 9 17 15 19 23 12 19 5 23 7 15 1 9 9 8 Z',
  Diamond: 'M12 1 L22 12 12 23 2 12 Z',
  Drop: 'M12 1 C10 6 3 10 3 15 C3 26 21 26 21 15 C21 10 14 6 12 1 Z',
}

const Stage = memo(function Stage({ count, preset, deform, gl, seed, running, update, finish }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const submit = useRef<(frame: Frame) => void>(() => {})
  const scene = useRef<ReturnType<typeof mountLandscape> | null>(null)
  const previous = useRef(false)

  useEffect(() => {
    const layer = canvas.current!
    // Only the comparison canvas acquires its own context. Auto uses the default selection.
    if (
      gl &&
      !layer
        .getContext('webgl2', {
          antialias: false,
          depth: false,
          preserveDrawingBuffer: true,
        })
        ?.getExtension('EXT_color_buffer_float')
    ) {
      finish({ status: 'WebGL 2 unavailable. Choose Auto.' })
      return
    }
    scene.current = mountLandscape(root.current!, { canvas: layer, onFrame: (frame) => submit.current(frame) })
    return () => {
      scene.current?.dispose()
      scene.current = null
    }
  }, [gl, finish])

  useEffect(() => {
    const handle = scene.current
    if (!handle) return
    const host = root.current!
    const layer = canvas.current!
    const move = motion({ count, preset, deform, seed }, Array.from(host.querySelectorAll('path')))
    let w = host.clientWidth,
      h = host.clientHeight
    const stopped = previous.current && !running
    previous.current = running
    if (!stopped) update(empty)
    const configured = performance.now()
    let raf = 0,
      first = 0,
      last = 0,
      prior = 0,
      page = 0,
      frames = 0
    let renderer = ''
    const intervals: number[] = []
    const stop = (status: string) => {
      cancelAnimationFrame(raf)
      finish({ status, renderer })
    }
    const tick = () => {
      const now = performance.now()
      const duration = now - first - 1000
      if (duration > 0) {
        page++
        if (duration >= 10000 || (duration >= 500 && now - last >= 500)) {
          const sorted = [...intervals].sort((a, b) => a - b)
          const fps = (n: number) => ((n * 1000) / duration).toFixed(1)
          const result = {
            status: duration >= 10000 ? 'Complete' : ((10000 - duration) / 1000).toFixed(1) + ' s left',
            renderer,
            page: fps(page),
            scene: fps(frames),
            p95: sorted.length >= 2 ? Math.round(sorted[Math.ceil(sorted.length * 0.95) - 1]) : undefined,
            label: [
              count + ' ' + preset,
              deform ? 'Deforming' : 'Fixed size',
              layer.width + '×' + layer.height,
              'Seed ' + seed,
            ].join(' · '),
          }
          if (duration >= 10000) return finish(result)
          update(result)
          last = now
        }
      }
      raf = requestAnimationFrame(tick)
    }
    submit.current = (frame) => {
      const now = performance.now()
      // Ignore a solve started before the settings changed.
      if (now - frame.ms < configured) return
      renderer = frame.renderer
      if (!first) {
        first = now
        if (!stopped) update({ renderer, status: running ? 'Warming up' : 'Ready' })
        if (running) raf = requestAnimationFrame(tick)
      }
      if (!running) return
      if (now - first >= 1000 && !frame.reused) {
        if (prior) intervals.push(now - prior)
        prior = now
        frames++
      }
      // Prepare exactly one new pose per submission. Landscape schedules the next frame.
      if (now - first < 11000) move(Math.max(1, now - first) / 1000, w, h)
    }
    if (!stopped) {
      move(0, w, h)
      handle.invalidate()
    }
    const resize = new ResizeObserver(() => {
      if (host.clientWidth === w && host.clientHeight === h) return
      w = host.clientWidth
      h = host.clientHeight
      if (running) stop('Resized')
      else move(0, w, h)
    })
    const hide = () => {
      if (running && document.hidden) stop('Hidden')
    }
    resize.observe(host)
    document.addEventListener('visibilitychange', hide)
    return () => {
      submit.current = () => {}
      cancelAnimationFrame(raf)
      resize.disconnect()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [count, preset, deform, gl, seed, running, update, finish])

  return (
    <div className="ls-bench-view">
      <div ref={root}>
        <svg width="100%" height="100%" aria-hidden="true">
          {Array.from({ length: count }, (_, i) => (
            <path key={i} className="ls" fill="none" />
          ))}
        </svg>
      </div>
      <canvas ref={canvas} aria-hidden="true" />
    </div>
  )
})

function newSeed() {
  return Math.floor(Math.random() * 900000) + 100000
}

function motion({ count, preset, deform, seed }: Omit<Settings, 'gl'>, nodes: SVGPathElement[]) {
  let state = seed
  const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
  const names = Object.keys(shapes)
  const density = Math.sqrt(32 / count)
  const size = 10 + 28 * density
  const power = 0.09 + 0.25 * density
  const items = nodes.map((node) => {
    node.setAttribute('d', shapes[preset] ?? shapes[names[Math.floor(random() * names.length)]])
    const style = node.style
    for (const n of [1, 2]) {
      style.setProperty('--ls-lamp-' + n + '-len', (n === 1 ? 20 : 45) + 25 * random() + '%')
      style.setProperty('--ls-lamp-' + n + '-power', String(power))
      style.setProperty('--ls-lamp-' + n + '-r', size * 0.6 + 'px')
    }
    style.setProperty('--ls-width', size * 0.13 + 'px')
    const angle = random() * Math.PI * 2
    const speed = 32 + random() * 74
    return {
      node,
      style,
      x: random(),
      y: random(),
      dx: Math.cos(angle) * speed,
      dy: Math.sin(angle) * speed,
      phase: random() * Math.PI * 2,
      turn: 0.12 + random() * 0.32,
      sign: random() < 0.5 ? -1 : 1,
    }
  })
  return (time: number, w: number, h: number) => {
    const margin = size * 0.7
    const width = Math.max(1, w - 2 * margin),
      height = Math.max(1, h - 2 * margin)
    for (const item of items) {
      const { node, style, phase, sign, turn } = item
      const x = margin + width * reflect(item.x + (time * item.dx) / width)
      const y = margin + height * reflect(item.y + (time * item.dy) / height)
      const wave = phase + time * (1.3 + turn * 3)
      const scale = (size / 24) * (deform ? 1 + 0.22 * Math.sin(wave) : 1)
      node.setAttribute('transform', 'translate(' + x + ' ' + y + ') scale(' + scale + ') translate(-12 -12)')
      style.setProperty('--ls-elevation', String(sign * (deform ? 2.5 + 1.4 * Math.cos(wave) : 2.5)))
      style.setProperty('--ls-lamp-1-at', ((phase * 15 + time * turn * 100) % 100) + '%')
      style.setProperty('--ls-lamp-2-at', ((phase * 15 + 50 + time * turn * 137) % 100) + '%')
    }
  }
}

function reflect(t: number) {
  return 1 - Math.abs(1 - (t - 2 * Math.floor(t / 2)))
}
