import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'
import type { Frame } from '@neui-tools/landscape'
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
      ...(['line', 'split'].includes(scene.subject) ? ['end', 'shape', 'end-scope'] : []),
    ],
    'Lamp 1': lampKeys(1),
    'Lamp 2': lampKeys(2),
    Scene: [...globalKeys],
  }
  const point = useRef<Scene['target'] | null>(null)
  const center = useRef(scene.target)
  const host = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null)
  const zoom = useRef<HTMLCanvasElement>(null),
    frame = useRef<HTMLDivElement>(null),
    back = useRef<HTMLDivElement>(null)
  // Read registered defaults from this build without writing them into Live CSS.
  function chooseGroup(next: string) {
    const root = host.current!
    const support = root.querySelector('.ls')!
    const defaults: Record<string, string> = { width: 'auto', enabled: 'on' }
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
  const invalidate = useRef(() => {})
  function move(next: Scene['target'] | null) {
    point.current = next
    invalidate.current()
  }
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
    const svg = root.querySelector('svg')
    // Copy the submitted texture before WebGPU presents it and releases its contents.
    const render = () => {
      const w = root.clientWidth,
        h = root.clientHeight,
        W = detail.clientWidth,
        H = detail.clientHeight
      if (!w || !h || !W || !H || !layer.width) return
      // Presets follow the SVG, including overflow in short panes. User picks are relative to the whole pane.
      const [u, v] = point.current ?? scene.target
      const artwork = point.current ? null : svg?.getBoundingClientRect()
      const pane = artwork && root.getBoundingClientRect()
      const cx = artwork && pane ? artwork.left - pane.left + u * artwork.width : u * w
      const cy = artwork && pane ? artwork.top - pane.top + v * artwork.height : v * h
      const x = Math.min(w - W / 8, Math.max(W / 8, cx))
      const y = Math.min(h - H / 8, Math.max(H / 8, cy))
      center.current = [x / w, y / h]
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
    const handle = observeScene(root, layer, render)
    invalidate.current = handle.invalidate
    const resize = new ResizeObserver(handle.invalidate)
    resize.observe(detail)
    return () => {
      resize.disconnect()
      handle.dispose()
    }
  }, [scene])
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
      const [x, y] = point.current ?? center.current
      move([clamp(x + delta[0] * 0.03), clamp(y + delta[1] * 0.03)])
    }
  }
  function subject(copy = false) {
    const style = inline(false),
      mark = copy ? '' : 'ls'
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
            move(null)
          }}
        >
          Reset
        </button>
      </div>
    </section>
  )
}

/** Fixed two-lamp composition with the exact utilities used to render it. */
export function LandscapeShowcase() {
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [renderer, setRenderer] = useState<Frame['renderer']>()
  useEffect(() => observeScene(host.current!, canvas.current!, setRenderer).dispose, [])
  return (
    <section className="ls-lesson" aria-label="Writing with light" data-example="ink">
      <div className="ls-views ls-showcase">
        <div className={`ls-stage ${lighting}`} ref={host}>
          <span className={`ls-word ${lettering}`}>landscape</span>
        </div>
        <canvas ref={canvas} aria-hidden="true" />
        <progress aria-label="Preparing relief" />
      </div>
      <div className="ls-foot">
        <details>
          <summary>Tailwind classes</summary>
          <pre><code>{`<div class="${lighting}">
  <span class="${lettering}">landscape</span>
</div>`}</code></pre>
        </details>
        <output aria-label="Active renderer">{renderer === 'CPU' ? 'Canvas 2D · CPU' : renderer}</output>
      </div>
    </section>
  )
}

const lighting = `ls-lift-[6px] ls-direct-[1.75] ls-bounce-[2.05]
  ls-sun-[1.85] ls-sun-angle-[319deg] ls-spec-[0.9]
  ls-amp-[15] ls-sag-[8] ls-blur-[0.6]`
const lettering = `ls ls-source-text ls-text-method-skeleton
    ls-elevation-[-1] ls-width-[4px] ls-bevel-[0px] ls-edge-[27%]
    ls-end-[24px] ls-shape-[-1] ls-end-scope-stroke
    ls-lamp-1-span-full ls-lamp-1-power-[1.8] ls-lamp-1-color-[#ffffff]
    ls-lamp-1-r-[118px] ls-lamp-1-offset-[-2px] ls-lamp-1-w-[1.5px]
    ls-lamp-1-in-[0%] ls-lamp-1-out-[100%] ls-lamp-1-soft-[20%]
    ls-lamp-2-span-full ls-lamp-2-power-[1.55] ls-lamp-2-color-[#000a01]
    ls-lamp-2-offset-[-2px] ls-lamp-2-in-[100%] ls-lamp-2-out-[0%] ls-lamp-2-soft-[1%]`

function observeScene(root: HTMLElement, layer: HTMLCanvasElement, onFrame: (renderer: Frame['renderer']) => void) {
  let sceneHandle: ReturnType<typeof mountLandscape> | undefined
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (entry.isIntersecting) {
        sceneHandle ??= mountLandscape(root, {
          canvas: layer,
          onFrame: ({ renderer }) => {
            layer.dataset.renderer = renderer
            onFrame(renderer)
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
  return {
    invalidate: () => sceneHandle?.invalidate(),
    dispose() {
      observer.disconnect()
      sceneHandle?.dispose()
    },
  }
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
