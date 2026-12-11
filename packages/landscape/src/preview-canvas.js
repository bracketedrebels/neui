import { createPreview } from './preview.js'

export function createPreviewCanvas(canvas, material, painted, failed, overlay, alpha = overlay) {
  const ctx = canvas.getContext('2d', { alpha })
  if (!ctx) throw Error('Браузер не предоставил холст для предпросмотра')
  let worker,
    local,
    latest,
    pending,
    sent,
    busy = false,
    disposed = false
  let scratch, displayed
  function present(crop) {
    if (!latest || disposed) return
    latest.crop = crop
    if (displayed !== latest) return
    drawCrop(latest)
    painted()
  }
  function drawCrop({ w, h, crop }) {
    const sx = scratch.width / w, sy = scratch.height / h
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(scratch, crop.x * sx, crop.y * sy, crop.w * sx, crop.h * sy, 0, 0, canvas.width, canvas.height)
  }
  function display({ width, height, rgba }, request) {
    const image = new ImageData(rgba, width, height)
    if (request.crop) {
      scratch ??= canvas.ownerDocument.createElement('canvas')
      if (scratch.width !== width) scratch.width = width
      if (scratch.height !== height) scratch.height = height
      scratch.getContext('2d').putImageData(image, 0, 0)
      displayed = request
      drawCrop(request)
    } else {
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      ctx.putImageData(image, 0, 0)
    }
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
        display(local(request), request)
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
        if (sent.w === latest.w && sent.h === latest.h && sent.backdrop === latest.backdrop &&
          JSON.stringify(sent.crop) === JSON.stringify(latest.crop)) display(data, sent)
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
    present,
    draw(actors, w, h, settings) {
      if (!(w > 0 && h > 0) || disposed) return
      const request = { actors: actors.map((a) => ({ ...a, glyph: glyphNames.get(a.glyph) })), w, h, ...settings, overlay }
      pending = latest = request
      submit()
    },
    dispose(clear = false) {
      if (clear) ctx.clearRect(0, 0, canvas.width, canvas.height)
      disposed = true
      worker?.terminate()
      worker = pending = latest = local = null
    },
  }
}
