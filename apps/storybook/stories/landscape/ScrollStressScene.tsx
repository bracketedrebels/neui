import './landscape.css'

const figures = Array.from({ length: 256 }, (_, i) => (
  <div key={i} className="neui-landscape neui-receive-light neui-cast-shadow" />
))

export function ScrollStressScene() {
  return (
    <section className="ls-example">
      <h2>Scroll stress · 256 figures</h2>
      <p>Scroll the grid. The amber arcs travel with their figures beneath a stationary canvas.</p>
      <div className="ls-scroll-stage" data-neui-landscape-stage="" data-neui-landscape-solid="">
        <div className="ls-scroll-port" role="region" aria-label="Scrolling relief" tabIndex={0}>
          <div className="ls-scroll-grid">{figures}</div>
        </div>
        <canvas id="landscape-demo-canvas" width="600" height="240" aria-hidden="true" />
      </div>
    </section>
  )
}
