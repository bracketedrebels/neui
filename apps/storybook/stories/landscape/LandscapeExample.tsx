import { useLayoutEffect, useRef, useState } from 'react'
import { examples, preset, storySlug } from './scenes'
import type { Actor, Example, Lamp, Scene } from './scenes'
import { attributes, figureUtilities, highlights, sceneUtilities, variableName } from './utilities'
import type { Utility } from './utilities'
import './landscape.css'

function View({ scene }: { scene: Scene }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current!
    function size() {
      const box = canvas.getBoundingClientRect(),
        dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = Math.max(1, Math.round(box.width * dpr)),
        h = Math.max(1, Math.round(box.height * dpr))
      if (canvas.width !== w) canvas.width = w
      if (canvas.height !== h) canvas.height = h
    }
    const observer = new ResizeObserver(size)
    size()
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])
  const stage = attributes(sceneUtilities(scene))
  return (
    <div
      className={'ls-stage ' + stage.className + (scene.light ? ' ls-light' : '')}
      style={stage.style}
      data-neui-landscape-stage=""
      data-neui-landscape-solid=""
    >
      {scene.actors.map((a, i) => {
        if (!a.enabled) return null
        const props = attributes(figureUtilities(a))
        return <div key={i} data-shape={a.shape} className={'ls-actor ' + props.className} style={props.style} />
      })}
      <canvas id="landscape-demo-canvas" ref={ref} aria-hidden="true" />
    </div>
  )
}
function AppliedUtilities({ scene, example }: { scene: Scene; example: Example }) {
  const groups = [
    { label: 'Scene', bindings: sceneUtilities(scene) },
    ...scene.actors.flatMap((actor, i) =>
      actor.enabled ? [{ label: i ? 'Figure B' : 'Figure A', bindings: figureUtilities(actor) }] : [],
    ),
  ]
  function entry([name, value]: Utility) {
    return (
      <li key={name}>
        <code>{name}</code>
        {value !== undefined && (
          <span>
            {variableName(name)} = {value}
          </span>
        )}
      </li>
    )
  }
  return (
    <section className="ls-applied" aria-label="Applied utilities">
      {groups.map(({ label, bindings }) => {
        const shown = Object.entries(bindings).filter(([key]) => highlights[example].some((k) => k === key))
        return (
          shown.length > 0 && (
            <div key={label}>
              <h3>{label}</h3>
              <ul>{shown.map(([, binding]) => entry(binding))}</ul>
            </div>
          )
        )
      })}
      <details>
        <summary>All applied classes and values</summary>
        {groups.map(({ label, bindings }) => (
          <div key={label}>
            <h3>{label}</h3>
            <ul>{Object.values(bindings).map(entry)}</ul>
          </div>
        ))}
      </details>
    </section>
  )
}
function Range({
  label,
  value,
  min = 0,
  max,
  step = 1,
  unit = '',
  binding,
  change,
}: {
  label: string
  value: number
  min?: number
  max: number
  step?: number
  unit?: string
  binding: Utility
  change: (n: number) => void
}) {
  return (
    <label className="ls-range">
      <span>{label}</span>
      <span aria-hidden="true" className="ls-value">
        {value}
        {unit}
      </span>
      <input
        type="range"
        aria-label={label}
        aria-valuetext={value + unit}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => change(e.target.valueAsNumber)}
      />
      <code className="ls-control-class">{binding[0]}</code>
    </label>
  )
}
function Toggle({ label, checked, change }: { label: string; checked: boolean; change: (b: boolean) => void }) {
  return (
    <label>
      <input type="checkbox" checked={checked} onChange={(e) => change(e.target.checked)} /> {label}
    </label>
  )
}
function Choice<T extends string>({
  label,
  value,
  options,
  change,
}: {
  label: string
  value: T
  options: readonly T[]
  change: (v: T) => void
}) {
  return (
    <label>
      {label}{' '}
      <select value={value} onChange={(e) => change(e.target.value as T)}>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  )
}
export function LandscapeExample({ example }: { example: Example }) {
  const [scene, setScene] = useState(() => preset(example))
  const [index, setIndex] = useState(0)
  const a = scene.actors[index],
    full = example === 'playground'
  const chosen = figureUtilities(a),
    second = figureUtilities(scene.actors[1]),
    shared = sceneUtilities(scene)
  const shows = (...cases: Example[]) => full || cases.includes(example)
  const update = (patch: Partial<Scene>) => setScene((prev) => ({ ...prev, ...patch }))
  function actor(patch: Partial<Actor>, i = index) {
    setScene((prev) => {
      const actors: [Actor, Actor] = [...prev.actors]
      actors[i] = { ...actors[i], ...patch }
      return { ...prev, actors }
    })
  }
  function lamp(i: number, patch: Partial<Lamp>) {
    const lamps: [Lamp, Lamp] = [...a.lamps]
    lamps[i] = { ...lamps[i], ...patch }
    actor({ lamps })
  }
  return (
    <section className="ls-example sb-unstyled" aria-label={examples[example][0]}>
      <h2>{examples[example][0]}</h2>
      <p>{examples[example][1]}</p>
      <View scene={scene} />
      <AppliedUtilities scene={scene} example={example} />
      <div className="ls-controls">
        {full && (
          <fieldset>
            <legend>Figure</legend>
            <label>
              Edit figure{' '}
              <select value={index} onChange={(e) => setIndex(+e.target.value)}>
                <option value="0">A</option>
                <option value="1">B</option>
              </select>
            </label>
            <Toggle label="Enabled" checked={a.enabled} change={(enabled) => actor({ enabled })} />
            <Choice
              label="Shape"
              value={a.shape}
              options={['squircle', 'circle', 'glyph']}
              change={(shape) => actor({ shape })}
            />
          </fieldset>
        )}
        {shows('circle', 'squircle', 'glyph', 'nested', 'overlap') && (
          <fieldset>
            <legend>Geometry</legend>
            {shows('circle', 'glyph') && (
              <Range
                binding={chosen.width}
                label={a.shape === 'circle' ? 'Diameter' : 'Width'}
                value={a.width}
                min={48}
                max={224}
                unit=" px"
                change={(width) => actor({ width })}
              />
            )}
            {full && a.shape === 'squircle' && (
              <Range
                binding={chosen.height}
                label="Height"
                value={a.height}
                min={48}
                max={200}
                unit=" px"
                change={(height) => actor({ height })}
              />
            )}
            {shows('squircle') && (
              <Range
                binding={chosen.radius}
                label="Corner radius"
                value={a.radius}
                max={96}
                unit=" px"
                change={(radius) => actor({ radius })}
              />
            )}
            {shows('overlap', 'nested') && (
              <Range
                binding={full ? chosen.x : second.x}
                label={full ? 'Horizontal position' : 'Figure B position'}
                value={full ? a.x : scene.actors[1].x}
                max={100}
                unit="%"
                change={(x) => actor({ x }, full ? index : 1)}
              />
            )}
            {full && (
              <Range
                binding={chosen.y}
                label="Vertical position"
                value={a.y}
                max={100}
                unit="%"
                change={(y) => actor({ y })}
              />
            )}
          </fieldset>
        )}
        {shows('support', 'bevel', 'contour', 'nested') && (
          <fieldset>
            <legend>Relief</legend>
            {shows('support') && (
              <Choice
                label="Support"
                value={a.support}
                options={['suspended', 'backed']}
                change={(support) => actor({ support })}
              />
            )}
            {full && (
              <Choice
                label="Contact"
                value={a.contact}
                options={['fill', 'contour']}
                change={(contact) => actor({ contact })}
              />
            )}
            {shows('contour') && (
              <Range
                binding={chosen.border}
                label="Border width"
                value={a.border}
                max={40}
                unit=" px"
                change={(border) => actor({ border })}
              />
            )}
            {full && (
              <>
                <Toggle label="Use DOM border" checked={a.autoWidth} change={(autoWidth) => actor({ autoWidth })} />
                {!a.autoWidth && (
                  <Range
                    binding={chosen.thickness}
                    label="Contour width"
                    value={a.contourWidth}
                    max={40}
                    unit=" px"
                    change={(contourWidth) => actor({ contourWidth })}
                  />
                )}
              </>
            )}
            {shows('support', 'bevel', 'nested') && (
              <Range
                binding={example === 'nested' ? second.elevation : chosen.elevation}
                label={example === 'nested' ? 'Inner ring elevation' : 'Elevation'}
                min={-32}
                max={32}
                value={example === 'nested' ? scene.actors[1].elevation : a.elevation}
                unit=" px"
                change={(elevation) => actor({ elevation }, example === 'nested' ? 1 : index)}
              />
            )}
            {shows('bevel') && (
              <>
                <Range
                  binding={chosen.curvature}
                  label="Face curvature"
                  value={a.curvature}
                  min={-1}
                  max={1}
                  step={0.05}
                  change={(curvature) => actor({ curvature })}
                />
                <Range
                  binding={chosen.bevel}
                  label="Bevel"
                  value={a.bevel}
                  max={16}
                  unit=" px"
                  change={(bevel) => actor({ bevel })}
                />
              </>
            )}
          </fieldset>
        )}
        {a.lamps.map(
          (source, i) =>
            (i === 0 ? shows('point', 'arc', 'twoPoints', 'twoArcs', 'glyph') : shows('twoPoints', 'twoArcs')) && (
              <fieldset key={i}>
                <legend>Source {i + 1}</legend>
                <Range
                  binding={i ? chosen.at2 : chosen.at}
                  label="Start"
                  value={source.at}
                  max={100}
                  unit="%"
                  change={(at) => lamp(i, { at })}
                />
                {shows('arc', 'twoArcs') && (
                  <Range
                    binding={i ? chosen.length2 : chosen.length}
                    label="Length"
                    value={source.length}
                    max={100}
                    unit="%"
                    change={(length) => lamp(i, { length })}
                  />
                )}
                <Toggle
                  label="Use contour width"
                  checked={source.width === undefined}
                  change={(auto) => lamp(i, { width: auto ? undefined : a.autoWidth ? a.border : a.contourWidth })}
                />
                {source.width !== undefined && (
                  <Range
                    binding={i ? chosen.sourceWidth2 : chosen.sourceWidth}
                    label="Source width"
                    value={source.width}
                    max={40}
                    step={0.25}
                    unit=" px"
                    change={(width) => lamp(i, { width })}
                  />
                )}
                {full && (
                  <>
                    <Range
                      binding={i ? chosen.power2 : chosen.power}
                      label="Strength"
                      value={source.power}
                      max={10}
                      step={0.25}
                      change={(power) => lamp(i, { power })}
                    />
                    <label>
                      Colour{' '}
                      <input type="color" value={source.color} onChange={(e) => lamp(i, { color: e.target.value })} />
                    </label>
                  </>
                )}
              </fieldset>
            ),
        )}
        {shows('shadows') && (
          <fieldset>
            <legend>Lighting masks</legend>
            <Toggle label="Cast shadow" checked={a.casts} change={(casts) => actor({ casts })} />
            <Toggle
              label="Receive light"
              checked={scene.actors[full ? index : 1].receives}
              change={(receives) => actor({ receives }, full ? index : 1)}
            />
          </fieldset>
        )}
        <fieldset>
          <legend>Scene</legend>
          {shows('global') && (
            <>
              <Range
                binding={shared.angle}
                label="Direction"
                value={scene.angle}
                max={360}
                unit="°"
                change={(angle) => update({ angle })}
              />
              <Range
                binding={shared.globalPower}
                label="Global power"
                value={scene.power}
                max={5}
                step={0.1}
                change={(power) => update({ power })}
              />
            </>
          )}
          {shows('overlap') && (
            <Toggle label="Smooth intersections" checked={scene.smooth} change={(smooth) => update({ smooth })} />
          )}
          <Toggle label="Light cloth" checked={scene.light} change={(light) => update({ light })} />
          <button
            type="button"
            onClick={() => {
              setScene(preset(example))
              setIndex(0)
            }}
          >
            Reset
          </button>
        </fieldset>
      </div>
    </section>
  )
}
export function LandscapeGallery() {
  const [key, set] = useState<Example>('circle')
  return (
    <div className="ls-gallery sb-unstyled">
      <label>
        Example{' '}
        <select value={key} onChange={(e) => set(e.target.value as Example)}>
          {(Object.keys(examples) as Example[]).map((k) => (
            <option key={k} value={k}>
              {examples[k][0]}
            </option>
          ))}
        </select>
      </label>
      <a href={'./iframe.html?viewMode=story&id=utilities-landscape--' + storySlug(key)}>Open this example</a>
      <LandscapeExample key={key} example={key} />
    </div>
  )
}
