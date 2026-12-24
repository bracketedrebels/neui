import {
  compose,
  boxVS,
  vs,
  distanceVS,
  distanceFS,
  horizontalFS,
  verticalFS,
  lightVS,
  lightFS,
  bounceFS,
  filterFS,
} from './shaders.js'
import { activeLights, emission, intervals, layout, padding } from './material.js'
import { cornerLength, glowClip, grooveBox } from './boxes.js'
import { screenGrid } from './grid.js'
import { step } from './kernel.js'
import { sunVector } from 'virtual:landscape'
export function renderer(target) {
  // Probe before committing the visible canvas to a context type. A 2D context
  // cannot be acquired after WebGL initialization, even if an extension is missing.
  if (available === undefined) {
    const probe = document.createElement('canvas').getContext('webgl2', options)
    available = !!probe?.getExtension('EXT_color_buffer_float')
    probe?.getExtension('WEBGL_lose_context')?.loseContext()
  }
  if (!available) return null
  let layer = target
  let gl = layer.getContext('webgl2', { ...options, preserveDrawingBuffer: true })
  if (!gl) {
    // A caller may already have acquired the visible canvas for Canvas 2D.
    layer = document.createElement('canvas')
    gl = layer.getContext('webgl2', options)
  }
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null
  const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE)
  function program(v, f) {
    const p = gl.createProgram()
    for (const [type, code] of [
      [gl.VERTEX_SHADER, v],
      [gl.FRAGMENT_SHADER, f],
    ]) {
      const sh = gl.createShader(type)
      gl.shaderSource(sh, code)
      gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh))
      gl.attachShader(p, sh)
      gl.deleteShader(sh)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
    const loc = {}
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(p, i)
      loc[name] = gl.getUniformLocation(p, name)
    }
    return { p, loc }
  }
  const distance = program(distanceVS, distanceFS),
    horizontal = program(vs, horizontalFS),
    vertical = program(vs, verticalFS),
    direct = program(lightVS, lightFS),
    bounce = program(vs, bounceFS),
    blur = program(vs, filterFS),
    main = program(vs, compose(false)),
    boxes = program(boxVS, compose(true))
  const tex = Array.from({ length: 10 }, (_, unit) => {
    const obj = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, obj)
    const mode = [1, 2, 7, 8, 9].includes(unit) ? gl.NEAREST : gl.LINEAR
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, mode)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
    return { obj }
  })
  function upload(unit, w, h, data = null) {
    const t = tex[unit]
    gl.activeTexture(gl.TEXTURE0 + unit)
    if (t.w !== w || t.h !== h) {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        unit === 7 ? gl.R32F : [1, 2, 8, 9].includes(unit) ? gl.RGBA32F : gl.RGBA16F,
        w,
        h,
        0,
        unit === 7 ? gl.RED : gl.RGBA,
        gl.FLOAT,
        data,
      )
      t.w = w
      t.h = h
      if (unit !== 2 && unit !== 9) {
        t.fb ??= gl.createFramebuffer()
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.obj, 0)
        if (unit === 1) {
          gl.bindRenderbuffer(gl.RENDERBUFFER, depth)
          gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h)
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth)
        }
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
          throw Error('Framebuffer creation failed')
      }
    } else if (data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.FLOAT, data)
    return t
  }
  const vao = gl.createVertexArray(),
    buffer = gl.createBuffer()
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0)
  gl.vertexAttribDivisor(0, 1)
  gl.bindVertexArray(null)
  const depth = gl.createRenderbuffer()
  let lastField, lastWidth, lastHeight, atlas, grid, atlasKey, lightKey, bounceKey, filterKey, segmentKey
  function draw(ctx, fields, items, scene, W, H) {
    const { sun, angle, sunColor, amp, spec, lift, filter } = scene
    const w = ctx.canvas.width,
      h = ctx.canvas.height
    if (layer.width !== w || layer.height !== h) {
      layer.width = w
      layer.height = h
    }
    function pass({ p, loc }, dst) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst?.fb || null)
      gl.viewport(0, 0, dst?.w || w, dst?.h || h)
      gl.useProgram(p)
      gl.uniform2f(loc.extent, W, H)
      gl.uniform2f(loc.texels, dst?.w || w, dst?.h || h)
      if (loc.field) gl.uniform1i(loc.field, 0)
      return loc
    }
    const dw = Math.ceil(W / 2),
      dh = Math.ceil(H / 2),
      bw = Math.ceil(W / 4),
      bh = Math.ceil(H / 4)
    const D = upload(3, dw, dh),
      B = upload(4, bw, bh),
      tmp = upload(5, bw, bh),
      filtered = upload(6, bw, bh)
    if (lastField !== fields || lastWidth !== W || lastHeight !== H) {
      const fw = Math.ceil(W / step) + 1,
        fh = Math.ceil(H / step) + 1
      const surface = upload(0, fw, fh)
      if (!fields.length) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, surface.fb)
        gl.clearBufferfv(gl.COLOR, 0, neutral)
      } else {
        // Five smoothing taps and one central difference require a three-cell halo.
        const raw = upload(7, fw + 6, fh + 6)
        gl.bindFramebuffer(gl.FRAMEBUFFER, raw.fb)
        gl.clearBufferfv(gl.COLOR, 0, zero)
        for (const box of fields) {
          const x = box.x + 3,
            y = box.y + 3,
            left = Math.max(0, -x),
            top = Math.max(0, -y)
          const width = Math.min(box.w, raw.w - x) - left,
            height = Math.min(box.h, raw.h - y) - top
          if (width <= 0 || height <= 0) continue
          gl.pixelStorei(gl.UNPACK_ROW_LENGTH, box.w)
          gl.texSubImage2D(
            gl.TEXTURE_2D,
            0,
            x + left,
            y + top,
            width,
            height,
            gl.RED,
            gl.FLOAT,
            box.H,
            top * box.w + left,
          )
        }
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0)
        gl.uniform1i(pass(horizontal, upload(8, raw.w, raw.h)).raw, 7)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        gl.uniform1i(pass(vertical, surface).horizontal, 8)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }
      lastField = fields
      lastWidth = W
      lastHeight = H
      lightKey = null
    }
    // Uniform rounded boxes need no arc-length atlas until a lamp is active.
    const analytic = items.map((g) => analyticBox(g, W / w))
    const sampled = items.filter((_, i) => !analytic[i])
    // Side lights use the original segment coefficients for emission, but
    // their filament position can be recovered from the rounded box.
    const frames = items.map((g, i) => analytic[i] || sideLights(g, W / w))
    const bands = !fields.length && frames.every((box, i) => box && items[i].z < 0)
    const key = JSON.stringify([W, H, w, h, bands, sampled.map((g) => [g.geomKey, margin(g)])])
    if (key !== atlasKey) {
      atlas = bands ? { aw: 1, ah: 1, tiles: sampled.map(() => ({})) } : layout(sampled, W, w, h, limit, margin)
      grid = !bands && screenGrid(atlas.tiles, w, h, limit)
      const curve = upload(1, atlas.aw, atlas.ah)
      if (sampled.length) {
        const originals = sampled.map((g) => g.source ?? g)
        const geometry = JSON.stringify(originals.map((g) => g.geomKey))
        let count = 0
        originals.forEach((g, i) => {
          atlas.tiles[i].first = count
          count += g.segments.length
        })
        if (geometry !== segmentKey) {
          // Two RGBA records per segment, shared by the distance and light passes.
          const width = Math.min(limit, 2 * count),
            height = Math.ceil((2 * count) / width)
          if (height > limit) throw Error('Too many path segments')
          const data = new Float32Array(width * height * 4)
          let offset = 0
          for (const g of originals)
            g.paths.forEach(({ first, last }, path) => {
              for (let i = first; i <= last; i++) {
                const [x, y, u, v, d, k] = g.segments[i]
                data.set([x, y, u, v, d, k, path, 0], offset)
                offset += 8
              }
            })
          upload(9, width, height, data)
          segmentKey = geometry
        }
      }
      if (!bands && sampled.length) {
        const loc = pass(distance, curve)
        gl.uniform1i(loc.segments, 9)
        gl.uniform1f(loc.pixel, W / w)
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
        gl.enable(gl.DEPTH_TEST)
        gl.enable(gl.SCISSOR_TEST)
        atlas.tiles.forEach((a, i) => {
          gl.scissor(a.u, a.v, a.tw, a.th)
          gl.uniform1f(loc.pad, a.pad)
          gl.uniform2f(loc.translation, a.u - a.x, a.v - a.y)
          const g = sampled[i]
          if (g.source) {
            g.paths.forEach((p, index) => {
              gl.uniform1i(loc.first, a.first + p.from)
              gl.uniform3f(loc.clipRun, p.start, p.end, index)
              gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, p.last - p.first + 1)
            })
          } else {
            gl.uniform1i(loc.first, a.first)
            gl.uniform3f(loc.clipRun, 0, 0, -1)
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, g.segments.length)
          }
        })
        gl.disable(gl.SCISSOR_TEST)
        gl.disable(gl.DEPTH_TEST)
      }
      atlasKey = key
    }
    const meta = [],
      ranges = []
    let tileIndex = 0
    items.forEach((g, index) => {
      if (analytic[index] || bands) {
        // Negative tile flags select unlit/lit boxes (-1/-2), or their
        // corner-cut variants (-3/-4). The metadata stride stays 8 texels.
        const [cx, cy, hx, hy, r, a, b, corner, endRadius = r] = frames[index]
        const lit = !analytic[index]
        const flag = (lit ? -2 : -1) - (corner ? 2 : 0)
        meta.push(cx, cy, hx, hy, r, a, b, flag, g.width, g.z, g.edge, g.bevel)
        if (lit) {
          for (const l of g.lamps) {
            meta.push(l.at, l.len, l.w, l.power, ...l.color, l.offset)
            if (l.power && (scene.direct || scene.bounce)) halo(g, l, scene, ranges)
          }
        } else {
          meta.push(...emptyLamps)
        }
        const quarter = lit && corner ? cornerLength(g.L, hx, hy, r, endRadius) : 0
        meta.push(endRadius, quarter, lit ? g.L : 0, -1)
        return
      }
      const a = atlas.tiles[tileIndex++]
      meta.push(a.x, a.y, a.tw, a.th, a.u, a.v, g.L, g.source?.closed ? 2 : +g.closed, g.width, g.z, g.edge, g.bevel)
      for (const l of g.lamps) meta.push(l.at, l.len, l.w, l.power, ...l.color, l.offset)
      meta.push(g.end, g.shape, ranges.length / 8, g.whole ? -g.paths.length : g.paths.length)
      // Offset filaments terminate along the wall normal, even on a round support cap.
      for (const p of g.paths) {
        const a = g.segments[p.first],
          b = g.segments[p.last]
        ranges.push(
          p.start,
          p.end,
          p.before ? -p.before : +p.left,
          p.after ? -p.after : +p.right,
          -a[3] / a[4],
          a[2] / a[4],
          -b[3] / b[4],
          b[2] / b[4],
        )
      }
    })
    const rows = Math.max(1, items.length + Math.ceil(ranges.length / 32))
    if (rows > limit) throw Error('Слишком много штрихов для атласа')
    // Atlas order matches scene order only when every support has a tile.
    const indexed = grid && sampled.length === items.length && rows + grid.rows <= limit
    const packed = new Float32Array((rows + (indexed ? grid.rows : 0)) * 32)
    if (indexed) packed.set(grid.data, rows * 32)
    packed.set(meta)
    packed.set(ranges, meta.length)
    upload(2, 8, packed.length / 32, packed)
    const lit = items.some((g) => g.lamps.some((l) => l.power > 0))
    const lk = JSON.stringify([
      spec,
      lift,
      items.map((g) => [g.geomKey, g.width, g.z, g.end, g.shape, g.whole, g.lamps]),
    ])
    if (lit && (scene.direct || scene.bounce) && lightKey !== lk) {
      const loc = pass(direct, D)
      gl.uniform2f(loc.response, spec, lift)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.uniform1i(loc.segments, 9)
      gl.uniform1i(loc.meta, 2)
      gl.uniform1i(loc.count, items.length)
      let index = 0
      items.forEach((g, item) => {
        if (analytic[item]) return
        const { first } = atlas.tiles[index++]
        gl.uniform1i(loc.item, item)
        for (const lamp of g.lamps) {
          if (!lamp.power) continue
          gl.uniform4f(loc.lamp, lamp.r, lamp.in, lamp.out, lamp.offset)
          gl.uniform4f(loc.lightColor, ...lamp.color, lamp.power)
          gl.uniform1f(loc.softness, lamp.soft)
          if (g.source) {
            gl.bindVertexArray(null)
            activeLights(g, lamp, (p, index, grid) => {
              const begin = first + p.from
              gl.uniform1i(loc.visibleRun, index)
              gl.uniform2i(loc.run, begin, begin + p.last - p.first + 1)
              gl.uniform4f(loc.grid, grid.start, grid.span, grid.pitch, grid.total)
              gl.uniform1i(loc.cell, grid.first)
              gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, grid.count)
            })
            continue
          }
          gl.uniform1i(loc.visibleRun, -1)
          if (g.paths.length === 1) {
            // A continuous stroke needs just one clipped sampling grid per lamp.
            const grid = emission(g, lamp)
            gl.bindVertexArray(null)
            gl.uniform2i(loc.run, first, first + g.segments.length)
            gl.uniform4f(loc.grid, grid.start, grid.span, grid.pitch, grid.total)
            gl.uniform1i(loc.cell, grid.first)
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, grid.count)
          } else {
            // A cell crossing a pen lift must emit separately on each side.
            const samples = []
            intervals(g, lamp, (j, s, weight) => samples.push(first + j, s, weight))
            gl.bindVertexArray(vao)
            gl.uniform2i(loc.run, 0, 0)
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(samples), gl.DYNAMIC_DRAW)
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, samples.length / 3)
          }
        }
      })
      gl.disable(gl.BLEND)
      gl.bindVertexArray(null)
      lightKey = lk
      bounceKey = null
    }
    if (lit && scene.bounce) {
      if (!bounceKey) {
        const loc = pass(bounce, B)
        gl.uniform1i(loc.directMap, 3)
        gl.uniform1i(loc.flatField, +!fields.length)
        if (bands) {
          // Bounce and direct textures share the document's top-to-bottom axis.
          // Clear the old light before limiting the gather to this frame's halos.
          let left = W, top = H, right = 0, bottom = 0
          for (let i = 0; i < ranges.length; i += 4) {
            left = Math.min(left, ranges[i])
            top = Math.min(top, ranges[i + 1])
            right = Math.max(right, ranges[i + 2])
            bottom = Math.max(bottom, ranges[i + 3])
          }
          const x = Math.floor(Math.max(0, left) * bw / W)
          const y = Math.floor(Math.max(0, top) * bh / H)
          gl.clearBufferfv(gl.COLOR, 0, zero)
          gl.enable(gl.SCISSOR_TEST)
          gl.scissor(x, y, Math.max(0, Math.ceil(Math.min(right, W) * bw / W) - x),
            Math.max(0, Math.ceil(Math.min(bottom, H) * bh / H) - y))
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        if (bands) gl.disable(gl.SCISSOR_TEST)
        bounceKey = true
        filterKey = null
      }
      if (filter && filterKey !== filter) {
        for (const [src, dest, x, y] of [
          [4, tmp, filter / bw, 0],
          [5, filtered, 0, filter / bh],
        ]) {
          const loc = pass(blur, dest)
          gl.uniform1i(loc.src, src)
          gl.uniform2f(loc.axis, x, y)
          gl.drawArrays(gl.TRIANGLES, 0, 3)
        }
        filterKey = filter
      }
    }
    const useAtlas = sampled.length && !bands
    const loc = pass(useAtlas ? main : boxes)
    gl.uniform1i(loc.count, items.length)
    if (useAtlas) gl.uniform3i(loc.gridInfo, indexed ? grid.columns : 0, rows, indexed ? grid.size : 1)
    gl.uniform1i(loc.curve, 1)
    gl.uniform1i(loc.meta, 2)
    gl.uniform1i(loc.directMap, 3)
    gl.uniform1i(loc.bounceMap, filter ? 6 : 4)
    gl.uniform2fv(loc.sunDir, sunVector(angle))
    gl.uniform3fv(loc.sunColor, sunColor)
    gl.uniform3f(loc.gain, lit ? scene.direct : 0, lit ? scene.bounce : 0, sun)
    const clip = lit && glowClip(items)
    gl.uniform4fv(loc.glowBox, clip?.rect ?? zero)
    if (clip) gl.uniform4fv(loc.glowRadii, clip.radii)
    gl.uniform1f(loc.noiseLevel, amp)
    // A recessed-only scene is transparent outside the groove footprints.
    // Shade the edges in a single draw. The fragment program still resolves
    // the union of every overlapping support in the original order.
    if (!useAtlas) gl.uniform1i(loc.bands, +bands)
    if (bands) {
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      if (items.length) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, items.length * 8 + ranges.length / 4)
    } else gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (layer === target) return
    ctx.save()
    ctx.resetTransform()
    ctx.drawImage(layer, 0, 0)
    ctx.restore()
  }
  draw.context = layer === target ? gl : null
  draw.dispose = () => {
    if (layer !== target) {
      gl.getExtension('WEBGL_lose_context')?.loseContext()
      return
    }
    // Remounts reuse the same canvas. Release our objects without losing its context.
    gl.useProgram(null)
    for (const { p } of [distance, horizontal, vertical, direct, bounce, blur, main, boxes]) gl.deleteProgram(p)
    for (const { obj, fb } of tex) {
      if (fb) gl.deleteFramebuffer(fb)
      gl.deleteTexture(obj)
    }
    gl.deleteRenderbuffer(depth)
    gl.deleteVertexArray(vao)
    gl.deleteBuffer(buffer)
  }
  return draw
}

let available
const options = { alpha: true, antialias: false, premultipliedAlpha: true, depth: false }
const neutral = new Float32Array(4).fill(0.5),
  zero = new Float32Array(4)
const emptyLamps = Array(16).fill(0)
function analyticBox(g, pixel) {
  if (g.lamps.some((lamp) => lamp.power > 0)) return null
  if (g.box && g.closed && !g.box[5]) return [...g.box, 0, 0]
  const box = grooveBox(g)
  // Inside the gap the top edge must be the only edge within shading distance.
  return box && (box[8] ?? box[4]) > g.width / 2 + Math.max(1.12 * pixel, g.bevel) ? box : null
}

// Only lights clear of both caps can skip the atlas. Wrapping lamps, sharp
// corners and arbitrary offsets keep the general path implementation.
function sideLights(g, pixel) {
  const box = grooveBox(g)
  if (!box || !g.source) return null
  const [cx, , hx, , r, left, right, corner, endRadius = r] = box
  if (endRadius <= g.width / 2 + Math.max(1.2 * pixel, g.bevel)) return null
  const start = 2 * hx - (corner ? r : 2 * r)
  const clearance = corner ? start - left : Math.min(left - (cx - hx + r), cx + hx - r - right)
  for (const l of g.lamps) {
    if (!l.power) continue
    const reach = Math.abs(l.offset) + l.w / 2 + 1.2 * pixel
    if (reach >= endRadius || reach > g.width / 2 + Math.max(1.12 * pixel, g.bevel) + 0.5 ||
        l.at * g.L < start - 0.01 || l.at + l.len > 1.00001 ||
        clearance < reach) return null
  }
  return box
}

// Cover only pixels reachable from the lamp samples. Bounce reaches 70.3px
// plus four shifted taps and the separable blur on the quarter-size texture.
function halo(g, lamp, scene, out) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  intervals(g, lamp, (i, s) => {
    const [x, y, u, v, d, k] = g.segments[i]
    const a = x + (u * (s - k) - v * lamp.offset) / d
    const b = y + (v * (s - k) + u * lamp.offset) / d
    left = Math.min(left, a)
    right = Math.max(right, a)
    top = Math.min(top, b)
    bottom = Math.max(bottom, b)
  })
  const pad = lamp.r + (scene.bounce ? 88 + 22 * scene.filter : 6)
  if (left <= right) out.push(left - pad, top - pad, right + pad, bottom + pad)
}

// Round the margin up so small changes in offset and width reuse the same GPU atlas.
function margin(g) {
  return Math.ceil(padding(g) / 8) * 8
}
