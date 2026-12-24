/** Resolve capabilities before importing a backend or locking the user's canvas. */
export async function connect(canvas, current, restart) {
  const locked = contexts.get(canvas)
  const device = locked === 'webgl2' ? undefined : await acquire()
  if (!current()) return
  if (device) {
    try {
      const { prepare } = await import('./webgpu.js')
      const mount = await prepare(device)
      if (!current()) return
      const backend = mount(canvas, restart, () => contexts.set(canvas, 'webgpu'))
      if (backend) return backend
    } catch (error) {
      console.warn('WebGPU initialization failed', error)
    }
  }
  if (!current()) return
  if (contexts.get(canvas) === 'webgpu') throw Error('Cannot restore WebGPU on this canvas')
  if (supportsGL()) {
    try {
      const { mountGL } = await import('./gpu.js')
      if (!current()) return
      const backend = mountGL(canvas, restart, () => contexts.set(canvas, 'webgl2'))
      if (backend) return backend
    } catch (error) {
      console.warn('WebGL 2 initialization failed', error)
    }
  }
  if (!current()) return
  if (contexts.get(canvas) === 'webgl2') throw Error('Cannot restore WebGL on this canvas')
  const { mountCPU } = await import('./paint.js')
  if (current()) return mountCPU(canvas)
}

// Concurrent scenes share one device and its compiled pipelines. Do not retain
// failed acquisitions, or reuse a device after the browser has invalidated it.
let pending
function acquire() {
  if (pending) return pending
  const attempt = request()
  pending = attempt
  function reset() {
    if (pending === attempt) pending = undefined
  }
  attempt.then(device => {
    if (device) device.lost.then(reset)
    else reset()
  })
  return attempt
}

async function request() {
  try {
    const adapter = await navigator.gpu?.requestAdapter()
    if (!adapter) return
    const device = await adapter.requestDevice()
    // A software adapter can compile shaders even when the compositor cannot
    // present its textures. Check before locking the application's canvas.
    if (adapter.info?.isFallbackAdapter && !(await canPresent(device))) {
      device.destroy()
      return
    }
    return device
  } catch {
    return undefined
  }
}

// A browser cannot change the context type of an existing canvas, even after loss.
const contexts = new WeakMap()
const options = { alpha: true, antialias: false, premultipliedAlpha: true, depth: false }
let available
function supportsGL() {
  // Probe before committing the visible canvas to a context type. A 2D context
  // cannot be acquired after WebGL initialization, even if an extension is missing.
  if (available === undefined) {
    const probe = document.createElement('canvas').getContext('webgl2', options)
    available = !!probe?.getExtension('EXT_color_buffer_float')
    probe?.getExtension('WEBGL_lose_context')?.loseContext()
  }
  return available
}

async function canPresent(device) {
  const probe = document.createElement('canvas')
  probe.width = probe.height = 1
  const context = probe.getContext('webgpu')
  if (!context) return false
  try {
    context.configure({ device, format: navigator.gpu.getPreferredCanvasFormat() })
    const encoder = device.createCommandEncoder()
    encoder.beginRenderPass({
      colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }],
    }).end()
    device.queue.submit([encoder.finish()])
    return await Promise.race([device.lost.then(() => false), device.queue.onSubmittedWorkDone().then(() => true)])
  } catch {
    return false
  } finally {
    context.unconfigure()
  }
}
