import { mountLandscape } from '@neui-tools/landscape'
import { useLayoutEffect, useRef, useState } from 'react'
import './attachment.css'

/** Compare shared and independent reference frames with a long sticky rectangle. */
export function Attachment() {
  const root = useRef<HTMLElement>(null)
  const meter = useRef<HTMLOutputElement>(null)
  const [mode, setMode] = useState('Sticky')
  const [expanded, setExpanded] = useState(false)
  const sticky = mode === 'Sticky'
  useLayoutEffect(() => {
    const main = root.current!
    const targets = main.parentElement!.querySelectorAll('canvas')
    const groups = mode === 'Mixed' ? Array.from(main.querySelectorAll('article')) :
      [main.querySelector<HTMLElement>('.reference-samples, section')!]
    const timings = groups.map(() => 0)
    const scenes = groups.map((group, i) => mountLandscape(group, {
      canvas: targets[i],
      scrollTimeline: mode !== 'Control',
      onFrame({ renderer, ms, reused }) {
        timings[i] = ms
        if (!meter.current) return
        meter.current.dataset.reused = String(reused)
        meter.current.value = renderer + ' · ' + timings.map(t => t.toFixed(1)).join('/') + ' ms'
      },
    }))
    return () => scenes.forEach(scene => scene.dispose())
  }, [mode])
  return (
    <div className="ls-reference">
      <main ref={root}>
        <div className="reference-title"><strong>Landscape</strong><output ref={meter} /></div>
        <nav aria-label="Reference frame">
          {['Control', 'World', 'Parallax', 'Viewport', 'Mixed', 'Sticky'].map(name =>
            <button type="button" key={name} aria-pressed={name === mode} onClick={() => setMode(name)}>{name}</button>)}
        </nav>
        {sticky ? (
          <section className="ls ls-sticky ls-sticky-block-[12px] ls-width-[4px] ls-elevation-[5] ls-lamp-1-at-[43%] ls-lamp-1-len-[6%] ls-lamp-1-power-[2]">
            <header>Projects</header>
            {Array.from({ length: expanded ? 144 : 3 }, (_, i) =>
              <div className="reference-row" key={i}><span>{String(i + 1).padStart(3, '0')}</span>{projects[i % projects.length]}</div>)}
            <footer>
              <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                {expanded ? 'Collapse' : 'Show all 144'}
              </button>
            </footer>
          </section>
        ) : (
          <div className="reference-samples">
            {['World', 'Parallax', 'Viewport'].map(name => {
              const sample = mode === 'Mixed' ? name : mode
              const weight = sample === 'Viewport' ? 'ls-attachment-viewport' :
                sample === 'Parallax' ? 'ls-attachment-block-[0.5]' : 'ls-attachment-world'
              return <article key={name} className={'ls ls-width-[5px] ls-elevation-[6] ls-lamp-1-power-[1.4] ' + weight}>
                {sample}<span>DOM</span>
              </article>
            })}
          </div>
        )}
        <p>Scroll down and reverse direction to compare the outline with the text.</p>
      </main>
      {Array.from({ length: mode === 'Mixed' ? 3 : 1 }, (_, index) =>
        <canvas key={mode + index} aria-hidden="true" />)}
    </div>
  )
}

const projects = ['Atlas · Design system', 'Orbit · Mobile', 'North · Analytics', 'Vector · Reports', 'Pulse · Notifications']
