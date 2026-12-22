import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'
import { mountLandscape } from '@neui-tools/landscape'
import { scenes, choices, globalKeys, limits } from './scenes'
import type { Example, Scene } from './scenes'
import './landscape.css'

/** Interactive scene with a movable detail view and live CSS. */
export function LandscapeExample({ example }: { example: Example }) {
  const scene: Scene = scenes[example]
  const [values, set] = useState(scene.defaults)
  const [group, setGroup] = useState('Focus')
  const [initial, setInitial] = useState<Record<string, string>>({})
  const lampKeys = (n: number) =>
    ['power', 'color', 'at', 'len', 'w', 'offset', 'r', 'in', 'out', 'soft'].map((k) => 'lamp-' + n + '-' + k)
  const groups: Record<string, string[]> = {
    Focus: scene.controls,
    Support: [
      'enabled',
      'elevation',
      'width',
      'edge',
      'bevel',
      ...(scene.subject === 'text' ? ['text-method'] : []),
      ...(['text', 'line', 'split'].includes(scene.subject) ? ['end', 'shape', 'end-scope'] : []),
    ],
    'Lamp 1': lampKeys(1),
    'Lamp 2': lampKeys(2),
    Scene: [...globalKeys],
  }
  const [point, move] = useState(scene.target)
  const host = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null)
  const zoom = useRef<HTMLCanvasElement>(null),
    frame = useRef<HTMLDivElement>(null),
    back = useRef<HTMLDivElement>(null)
  // Read registered defaults from this build without writing them into Live CSS.
  function chooseGroup(next: string) {
    const root = host.current!
    const support = root.querySelector('.ls')!
    const defaults: Record<string, string> = { width: 'auto', enabled: 'on', 'text-method': 'surface' }
    for (const k of groups[next]) {
      if (k in defaults || k in scene.defaults || k in initial) continue
      const node = globalKeys.has(k) ? root : support
      let v = getComputedStyle(node).getPropertyValue(property(k)).trim()
      if (k.endsWith('color') && v.startsWith('rgb(')) {
        const ctx = document.createElement('canvas').getContext('2d')!
        ctx.fillStyle = v
        v = ctx.fillStyle
      }
      defaults[k] = v
    }
    setInitial((old) => ({ ...old, ...defaults }))
    setGroup(next)
  }
  const draw = useRef(() => {})
  const pos = useRef(point)
  const styles = (global: boolean) =>
    Object.fromEntries(
      Object.entries(values)
        .filter(([k]) => globalKeys.has(k) === global)
        .map(([k, v]) => [property(k), v]),
    )
  const inline = (global: boolean) =>
    Object.fromEntries(
      Object.entries(styles(global)).map(([key, value]) => [
        key.replace(/^border-(width|radius)$/, (_, prop: string) =>
          prop === 'radius' ? 'borderRadius' : 'borderWidth',
        ),
        value,
      ]),
    ) as CSSProperties
  const declarations = (global: boolean) =>
    Object.entries(styles(global))
      .map(([k, v]) => '  ' + k + ': ' + v + ';')
      .join('\n')
  const source =
    (declarations(true) ? '.scene {\n' + declarations(true) + '\n}\n' : '') + '.ls {\n' + declarations(false) + '\n}'
  useEffect(() => {
    const root = host.current!,
      layer = canvas.current!,
      detail = zoom.current!,
      box = frame.current!,
      base = back.current!
    let sceneHandle: ReturnType<typeof mountLandscape> | undefined
    let pending = 0
    const render = () => {
      pending = 0
      const w = root.clientWidth,
        h = root.clientHeight,
        W = detail.clientWidth,
        H = detail.clientHeight
      if (!w || !h || !W || !H || !layer.width) return
      const x = Math.min(w - W / 8, Math.max(W / 8, pos.current[0] * w)),
        y = Math.min(h - H / 8, Math.max(H / 8, pos.current[1] * h))
      const left = x - W / 8,
        top = y - H / 8
      Object.assign(box.style, { width: W / 4 + 'px', height: H / 4 + 'px', left: left + 'px', top: top + 'px' })
      Object.assign(base.style, {
        width: w + 'px',
        height: h + 'px',
        transform: 'scale(4) translate(' + -left + 'px,' + -top + 'px)',
      })
      const ratio = window.devicePixelRatio
      const width = Math.round(W * ratio),
        height = Math.round(H * ratio)
      if (detail.width !== width) detail.width = width
      if (detail.height !== height) detail.height = height
      const ctx = detail.getContext('2d')!
      ctx.globalCompositeOperation = 'copy'
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(
        layer,
        (left * layer.width) / w,
        (top * layer.height) / h,
        ((W / 4) * layer.width) / w,
        ((H / 4) * layer.height) / h,
        0,
        0,
        detail.width,
        detail.height,
      )
    }
    // Give the compositor a chance to finish the main view before sampling its crop.
    const schedule = () => {
      if (!pending) pending = requestAnimationFrame(render)
    }
    draw.current = schedule
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          sceneHandle ??= mountLandscape(root, {
            canvas: layer,
            onFrame: ({ renderer }) => {
              layer.dataset.renderer = renderer
              schedule()
            },
          })
        } else if (sceneHandle) {
          sceneHandle.dispose()
          sceneHandle = undefined
        }
      },
      { rootMargin: '140px' },
    )
    observer.observe(root)
    const resize = new ResizeObserver(schedule)
    resize.observe(detail)
    return () => {
      cancelAnimationFrame(pending)
      observer.disconnect()
      resize.disconnect()
      sceneHandle?.dispose()
    }
  }, [])
  useEffect(() => {
    pos.current = point
    draw.current()
  }, [point])
  function key(e: KeyboardEvent) {
    const steps: Record<string, number[]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }
    const delta = steps[e.key]
    if (delta) {
      e.preventDefault()
      move(([x, y]) => [clamp(x + delta[0] * 0.03), clamp(y + delta[1] * 0.03)])
    }
  }
  function subject(copy = false) {
    const style = inline(false),
      mark = copy ? '' : 'ls'
    if (scene.subject === 'text')
      return (
        <span className={'ls-word ' + mark} style={style}>
          whispers
        </span>
      )
    if (scene.subject === 'box') return <div className={'ls-box ' + mark} style={style} />
    if (scene.subject === 'pair')
      return (
        <div className="ls-pair" style={style}>
          <div className={mark} style={style} />
          <div className={mark} style={style} />
        </div>
      )
    return (
      <svg viewBox="0 0 400 180">
        <path
          className={mark}
          style={style}
          stroke="transparent"
          strokeWidth="5"
          fill="none"
          d={paths[scene.subject]}
        />
      </svg>
    )
  }
  return (
    <section className="ls-lesson" aria-label={scene.title} data-example={example}>
      <div className="ls-views">
        <div className="ls-pane">
          <div className="ls-stage" ref={host} style={inline(true)}>
            {subject()}
          </div>
          <canvas ref={canvas} aria-hidden="true" />
          <div className="ls-crop" ref={frame} aria-hidden="true" />
          <button
            type="button"
            className="ls-inspect"
            aria-label="Move detail view"
            onKeyDown={key}
            onClick={(e) => {
              const b = e.currentTarget.getBoundingClientRect()
              if (e.detail) move([clamp((e.clientX - b.left) / b.width), clamp((e.clientY - b.top) / b.height)])
            }}
          />
        </div>
        <div className="ls-lens" aria-hidden="true">
          <div className="ls-stage" ref={back}>
            {subject(true)}
          </div>
          <canvas ref={zoom} />
          <b>4×</b>
        </div>
      </div>
      <div className="ls-note">{scene.focus}</div>
      <div className="ls-switch">
        <span>Controls</span>
        <select aria-label="Control group" value={group} onChange={(e) => chooseGroup(e.target.value)}>
          {Object.keys(groups).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      <div className="ls-fields">
        {groups[group].map((k) => (
          <Control
            key={k}
            name={k}
            value={values[k] ?? initial[k]}
            change={(v) => set((old) => ({ ...old, [k]: v }))}
          />
        ))}
      </div>
      <div className="ls-foot">
        <details>
          <summary>Live CSS</summary>
          <pre>{source}</pre>
        </details>
        <button
          onClick={() => {
            setGroup('Focus')
            set(scene.defaults)
            move(scene.target)
          }}
        >
          Reset
        </button>
      </div>
    </section>
  )
}

const paths = {
  line: 'M24 118 C124 -52 276 232 376 62',
  split: 'M22 116 C58 46 95 46 131 116 M151 116 C184 46 217 46 250 116 M270 116 C306 46 342 46 378 116',
  loop: 'M200 90 C105 -60 0 45 42 110 C100 210 182 114 200 90 C315 -62 400 67 358 114 C303 184 243 145 200 90Z',
}
const property = (key: string) => (key.startsWith('border-') ? key : key === 'gap' ? '--distance' : '--ls-' + key)
const clamp = (v: number) => Math.max(0, Math.min(1, v))
function Control({ name, value, change }: { name: string; value: string; change: (value: string) => void }) {
  const [min, max, step] = limits[name.replace(/^lamp-\d-/, '')] ?? [0, 100, 1]
  const auto = value === 'auto',
    unit = auto ? 'px' : value.replace(/^-?[.\d]+/, '')
  const label = property(name)
  return (
    <label>
      <span>
        {label}
        <output>{value}</output>
      </span>
      {choices[name] ? (
        <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
          {choices[name].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      ) : value.startsWith('#') ? (
        <input type="color" aria-label={label} value={value} onChange={(e) => change(e.target.value)} />
      ) : (
        <input
          type="range"
          aria-label={label}
          min={name === 'width' ? 0 : min}
          max={max}
          step={step}
          value={auto ? 0 : parseFloat(value)}
          onChange={(e) => change(name === 'width' && +e.target.value === 0 ? 'auto' : e.target.value + unit)}
        />
      )}
    </label>
  )
}
