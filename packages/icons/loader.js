const root = document.documentElement
const css = globalThis.CSS
const supports = css?.registerProperty && css.supports('mask-image', 'url("icon.svg")')
if (supports) start()

async function start() {
  if (css.paintWorklet?.addModule && css.supports('mask-image', 'paint(neui-icon)')) {
    try {
      await css.paintWorklet.addModule(new URL('./paint.js', import.meta.url).href)
      root.dataset.neuiIcons = 'paint'
      return
    } catch {}
  }
  try {
    const { mount } = await import('./fallback.js')
    mount(document)
    root.dataset.neuiIcons = 'png'
  } catch {
    // The CSS endpoint remains usable without the module.
  }
}
