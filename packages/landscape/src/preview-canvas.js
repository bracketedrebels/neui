import { createPreview } from './preview.js'

export function createPreviewCanvas(canvas, material, painted, failed, overlay) {
  const ctx = canvas.getContext('2d', { alpha: overlay })
  if (!ctx) throw Error('Браузер не предоставил холст для предпросмотра')
  let worker,
    local,
    latest,
    pending,
    signature,
    sent,
    busy = false,
    disposed = false
  function display({ width, height, rgba }) {
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    ctx.putImageData(new ImageData(rgba, width, height), 0, 0)
    painted()
  }
  function submit() {
    if (disposed || busy || !pending) return
    const request = pending
    pending = null
    if (worker) {
      busy = true
      sent = request
      try {
        worker.postMessage(request)
      } catch {
        useMainThread()
      }
    } else {
      try {
        display(local(request))
      } catch (error) {
        failed(error)
      }
    }
  }
  function useMainThread() {
    if (disposed || local) return
    worker?.terminate()
    worker = null
    local = createPreview(material)
    busy = false
    pending = latest
    submit()
  }
  try {
    worker = new Worker(new URL('./preview-worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => {
      if (disposed || !worker) return
      busy = false
      try {
        if (sent.w === latest.w && sent.h === latest.h && sent.light === latest.light) display(data)
      } catch (error) {
        failed(error)
        return
      }
      submit()
    }
    worker.onerror = worker.onmessageerror = useMainThread
    worker.postMessage({ material })
  } catch {
    useMainThread()
  }
  const glyphNames = new Map(Object.entries(material.glyphs).map(([name, glyph]) => [glyph, name]))
  return {
    draw(actors, w, h, settings) {
      if (!(w > 0 && h > 0) || disposed) return
      const request = { actors: actors.map((a) => ({ ...a, glyph: glyphNames.get(a.glyph) })), w, h, ...settings, overlay }
      const key = JSON.stringify(request)
      if (key === signature) return
      signature = key
      pending = latest = request
      submit()
    },
    dispose() {
      disposed = true
      worker?.terminate()
      worker = pending = latest = local = null
    },
  }
}
