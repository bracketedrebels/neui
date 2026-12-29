import { submissions } from './submissions.js'
import { sunVector } from 'virtual:landscape'
import { margin, metadata, needsAtlas, rasterKey } from './atlas.js'
import { screenGrid } from './grid.js'
import { step } from './kernel.js'
import { layout, sources } from './material.js'
import relief from './relief.wgsl?raw'
import distance from './distance.wgsl?raw'
import display from './display.wgsl?raw'

/** Compile once per device, before committing any application canvas to WebGPU. */
export function prepare(device) {
  let pending = programs.get(device)
  if (!pending) {
    pending = compile(device)
    programs.set(device, pending)
  }
  return pending
}

const programs = new WeakMap()

async function compile(device) {
  const format = navigator.gpu.getPreferredCanvasFormat()
  const surface = device.createShaderModule({ code: relief })
  const paths = device.createShaderModule({ code: distance })
  const shading = device.createShaderModule({ code: display })
  const compute = entryPoint => device.createComputePipelineAsync({
    label: entryPoint, layout: 'auto', compute: { module: surface, entryPoint },
  })
  const additive = { srcFactor: 'one', dstFactor: 'one', operation: 'add' }
  function render(entryPoint, target = 'rgba16float', attributes = 0) {
    const atlas = entryPoint === 'fragment'
    const module = atlas ? paths : shading
    const buffers = attributes ? [{
      stepMode: 'instance', arrayStride: attributes * 16,
      attributes: Array.from({ length: attributes }, (_, i) => ({
        shaderLocation: i, format: 'float32x4', offset: i * 16,
      })),
    }] : []
    return device.createRenderPipelineAsync({
      label: entryPoint, layout: 'auto',
      vertex: { module, entryPoint: atlas ? 'vertex' : attributes ? 'lampVertex' : 'screen', buffers },
      primitive: { topology: attributes ? 'triangle-strip' : 'triangle-list' },
      fragment: { module, entryPoint, targets: [{
        format: target,
        blend: entryPoint === 'lampFragment' ? { color: additive, alpha: additive } : undefined,
      }] },
      depthStencil: atlas ? { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' } : undefined,
    })
  }
  const [horizontal, vertical, curve, lamps, bounce, blurX, blurY, compose] = await Promise.all([
    compute('horizontal'), compute('vertical'), render('fragment', 'rgba32float', 3),
    render('lampFragment', 'rgba16float', 4), render('bounce'), render('blurX'), render('blurY'), render('compose', format),
  ])
  const sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' })
  const active = new Set()
  let lost = false
  device.lost.then(() => {
    lost = true
    for (const restart of [...active]) restart()
  })
  const shared = { device, sampler, horizontal, vertical, curve, lamps, bounce, blurX, blurY, compose }
  return (canvas, restart, lock) => {
    if (lost) return
    const direct = canvas.getContext('webgpu')
    if (direct) lock()
    const copy = direct ? null : canvas.getContext('2d')
    if (!direct && !copy) return
    const context = direct ?? document.createElement('canvas').getContext('webgpu')
    if (!context) return
    context.configure({ device, format, alphaMode: 'premultiplied' })
    const scene = createScene(shared, context)
    const flight = submissions(device.queue)
    active.add(restart)
    return {
      name: 'WebGPU',
      busy: flight.busy,
      lost: () => lost,
      draw(fields, items, settings, W, H) {
        if (copy && (context.canvas.width !== canvas.width || context.canvas.height !== canvas.height)) {
          context.canvas.width = canvas.width
          context.canvas.height = canvas.height
        }
        scene.draw(fields, items, settings, W, H)
        flight.submitted()
        if (copy) {
          copy.save()
          copy.resetTransform()
          copy.globalCompositeOperation = 'copy'
          copy.drawImage(context.canvas, 0, 0)
          copy.restore()
        }
      },
      dispose() {
        flight.dispose()
        active.delete(restart)
        scene.dispose()
        context.unconfigure()
        if (copy) {
          copy.resetTransform()
          copy.clearRect(0, 0, canvas.width, canvas.height)
        }
      },
    }
  }
}

function createScene(pipelines, context) {
  const { device, sampler } = pipelines
  const limit = device.limits.maxTextureDimension2D
  const resources = new Map()
  let lastField, atlasKey, curveKey, atlas, grid, lightKey, bounced, filtered

  function buffer(label, usage, data) {
    const size = typeof data === 'number' ? data : data.byteLength
    let resource = resources.get(label)
    if (!resource || resource.size < size) {
      resource?.destroy()
      resource = device.createBuffer({ label, size: Math.max(16, size), usage: usage | GPUBufferUsage.COPY_DST })
      resources.set(label, resource)
    }
    if (data.byteLength) device.queue.writeBuffer(resource, 0, data)
    return { buffer: resource }
  }

  function texture(label, width, height, format = 'rgba16float', extra = 0) {
    let resource = resources.get(label)
    if (resource?.width !== width || resource?.height !== height) {
      resource?.destroy()
      resource = device.createTexture({
        label, size: [width, height], format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | extra,
      })
      resources.set(label, resource)
    }
    return resource.createView()
  }

  function bind(pass, pipeline, inputs) {
    pass.setPipeline(pipeline)
    const entries = inputs.flatMap((resource, binding) => resource ? [{ resource, binding }] : [])
    pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries }))
  }

  function draw(fields, items, scene, W, H) {
    const { width: w, height: h } = context.canvas
    const encoder = device.createCommandEncoder()
    const dw = Math.ceil(W / 2), dh = Math.ceil(H / 2)
    const bw = Math.ceil(W / 4), bh = Math.ceil(H / 4)
    const fw = Math.ceil(W / step) + 1, fh = Math.ceil(H / step) + 1
    const field = texture('field', fw, fh, 'rgba16float', GPUTextureUsage.STORAGE_BINDING)
    const direct = texture('direct', dw, dh)
    const indirect = texture('bounce', bw, bh)
    const screen = (pipeline, view, inputs) => {
      const pass = encoder.beginRenderPass({ colorAttachments: [attachment(view)] })
      bind(pass, pipeline, inputs)
      pass.draw(3)
      pass.end()
    }

    if (fields !== lastField) {
      if (!fields.length) {
        encoder.beginRenderPass({ colorAttachments: [attachment(field, 0.5)] }).end()
      } else {
        const raw = buffer('heights', GPUBufferUsage.STORAGE, packHeights(fields, fw + 6, fh + 6))
        const rows = buffer('slopes', GPUBufferUsage.STORAGE, fw * (fh + 6) * 16)
        for (const [pipeline, inputs, height] of [
          [pipelines.horizontal, [raw, rows, field], fh + 6],
          [pipelines.vertical, [null, rows, field], fh],
        ]) {
          const pass = encoder.beginComputePass()
          bind(pass, pipeline, inputs)
          pass.dispatchWorkgroups(Math.ceil(fw / 8), Math.ceil(height / 8))
          pass.end()
        }
      }
      lastField = fields
      lightKey = undefined
    }

    const sampled = items.filter(needsAtlas)
    const key = JSON.stringify([W, H, w, h, sampled.map(g => [g.geomKey, margin(g)])])
    let raster = curveKey
    if (key !== atlasKey) {
      atlas = layout(sampled, W, w, h, limit, margin)
      grid = screenGrid(atlas.tiles, w, h, limit)
      raster = rasterKey(sampled, atlas, W / w)
    }
    const { aw, ah, tiles } = atlas
    const curve = texture('curve', aw, ah, 'rgba32float')
    if (raster !== curveKey && sampled.length) {
      const depth = texture('depth', aw, ah, 'depth24plus')
      const scale = buffer('atlas', GPUBufferUsage.UNIFORM, new Float32Array([aw, ah, W / w, 0]))
      const segments = buffer('segments', GPUBufferUsage.VERTEX, packSegments(sampled, tiles))
      const pass = encoder.beginRenderPass({
        colorAttachments: [attachment(curve)],
        depthStencilAttachment: { view: depth, depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'discard' },
      })
      bind(pass, pipelines.curve, [scale])
      pass.setVertexBuffer(0, segments.buffer)
      let first = 0
      for (const [i, tile] of tiles.entries()) {
        pass.setScissorRect(tile.u, tile.v, tile.tw, tile.th)
        const count = sampled[i].segments.length
        pass.draw(4, count, 0, first)
        first += count
      }
      pass.end()
    }
    curveKey = raster
    atlasKey = key
    const { packed, indexed, rows } = metadata(items, atlas, grid, limit)
    const records = buffer('records', GPUBufferUsage.STORAGE, packed)
    const lit = items.some(g => g.lamps.some(l => l.power > 0))
    const uniform = buffer('scene', GPUBufferUsage.UNIFORM, new Float32Array([
      W, H, w, h, ...sunVector(scene.angle), scene.sun, scene.amp, ...scene.sunColor, 0,
      lit ? scene.direct : 0, lit ? scene.bounce : 0, scene.spec, scene.lift,
      indexed ? grid.columns : 0, rows, indexed ? grid.size : 1, items.length,
      scene.filter / bw, scene.filter / bh, 0, 0,
    ]))
    if (lit && (scene.direct || scene.bounce)) {
      const lamps = JSON.stringify([scene.spec, scene.lift,
        items.map(g => [g.geomKey, g.width, g.z, g.end, g.shape, g.whole, g.lamps])])
      if (lightKey !== lamps) {
        const samples = sources(items)
        const pass = encoder.beginRenderPass({ colorAttachments: [attachment(direct)] })
        if (samples.length) {
          const vertices = buffer('lamps', GPUBufferUsage.VERTEX, samples)
          bind(pass, pipelines.lamps, [uniform, sampler, field])
          pass.setVertexBuffer(0, vertices.buffer)
          pass.draw(4, samples.length / 16)
        }
        pass.end()
        lightKey = lamps
        bounced = false
      }
      if (scene.bounce && !bounced) {
        screen(pipelines.bounce, indirect, [uniform, sampler, field, direct])
        bounced = true
        filtered = undefined
      }
    }
    let reflection = indirect
    if (lit && scene.bounce && scene.filter) {
      reflection = texture('filtered', bw, bh)
      if (filtered !== scene.filter) {
        const temp = texture('temp', bw, bh)
        screen(pipelines.blurX, temp, [uniform, sampler, null, indirect])
        screen(pipelines.blurY, reflection, [uniform, sampler, null, temp])
        filtered = scene.filter
      }
    }
    screen(pipelines.compose, context.getCurrentTexture().createView(),
      [uniform, sampler, field, direct, reflection, records, curve])
    device.queue.submit([encoder.finish()])
  }
  return { draw, dispose() {
    for (const resource of resources.values()) resource.destroy()
    resources.clear()
  } }
}

function attachment(view, value = 0) {
  return { view, loadOp: 'clear', storeOp: 'store', clearValue: [value, value, value, value] }
}

function packHeights(fields, width, height) {
  const data = new Float32Array(width * height)
  for (const box of fields) {
    const x = box.x + 3, y = box.y + 3
    const left = Math.max(0, -x), right = Math.min(box.w, width - x)
    if (right <= left) continue
    for (let j = Math.max(0, -y); j < Math.min(box.h, height - y); j++) {
      data.set(box.H.subarray(j * box.w + left, j * box.w + right), (y + j) * width + x + left)
    }
  }
  return data
}

function packSegments(items, tiles) {
  const data = new Float32Array(items.reduce((sum, g) => sum + g.segments.length, 0) * 12)
  let i = 0
  for (const [j, g] of items.entries()) {
    const { u, v, x, y, pad } = tiles[j]
    for (const [index, path] of g.paths.entries()) {
      for (let k = path.first; k <= path.last; k++) {
        const [a, b, dx, dy, length, start] = g.segments[k]
        data.set([a, b, dx, dy, length, start + index, 0, 0, u - x, v - y, pad, 0], i)
        i += 12
      }
    }
  }
  return data
}
