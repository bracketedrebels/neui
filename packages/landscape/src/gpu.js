import { compose, vs, lightVS, lightFS, bounceFS, filterFS } from './shaders.js'
import { sources, distances, heights } from './material.js'
import { sunVector } from 'virtual:landscape'
export function renderer() {
  const layer = document.createElement('canvas'),
    gl = layer.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, depth: false })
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
  const direct = program(lightVS, lightFS),
    bounce = program(vs, bounceFS),
    blur = program(vs, filterFS),
    main = program(vs, compose)
  const tex = Array.from({ length: 7 }, (_, unit) => {
    const obj = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, obj)
    const mode = unit === 1 || unit === 2 ? gl.NEAREST : gl.LINEAR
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
        unit === 1 || unit === 2 ? gl.RGBA32F : gl.RGBA16F,
        w,
        h,
        0,
        gl.RGBA,
        gl.FLOAT,
        data,
      )
      t.w = w
      t.h = h
      if (unit >= 3) {
        t.fb ??= gl.createFramebuffer()
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.obj, 0)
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
  for (let i = 0; i < 4; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, i * 16)
    gl.vertexAttribDivisor(i, 1)
  }
  gl.bindVertexArray(null)
  const cache = new WeakMap()
  let lastField, field, atlas, atlasKey, lightKey, bounceKey, filterKey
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
    if (lastField !== fields) {
      field = heights(fields, W, H)
      upload(0, field.w, field.h, field.data)
      lastField = fields
      lightKey = null
    }
    const key = JSON.stringify([
      W,
      H,
      w,
      h,
      items.map((g) => [g.geomKey, g.width, g.bevel, g.lamps.map((a) => a.offset)]),
    ])
    if (key !== atlasKey) {
      atlas = distances(items, W, H, w, h, limit, cache)
      upload(1, atlas.aw, atlas.ah)
      for (const a of atlas.tiles) gl.texSubImage2D(gl.TEXTURE_2D, 0, a.u, a.v, a.tw, a.th, gl.RGBA, gl.FLOAT, a.data)
      atlasKey = key
    }
    const meta = [],
      ranges = []
    items.forEach((g, i) => {
      const a = atlas.tiles[i]
      meta.push(a.x, a.y, a.tw, a.th, a.u, a.v, g.L, +g.closed, g.width, g.z, g.edge, g.bevel)
      for (const l of g.lamps) meta.push(l.at, l.len, l.w, l.power, ...l.color, l.offset)
      meta.push(g.end, g.shape, ranges.length / 8, g.whole ? -g.paths.length : g.paths.length)
      // Offset filaments terminate along the wall normal, even on a round support cap.
      for (const p of g.paths) {
        const a = g.segments[p.first],
          b = g.segments[p.last]
        ranges.push(p.start, p.end, +p.left, +p.right, -a[3] / a[4], a[2] / a[4], -b[3] / b[4], b[2] / b[4])
      }
    })
    const rows = Math.max(1, items.length + Math.ceil(ranges.length / 32))
    if (rows > limit) throw Error('Слишком много штрихов для атласа')
    const packed = new Float32Array(rows * 32)
    packed.set(meta)
    packed.set(ranges, meta.length)
    upload(2, 8, rows, packed)
    const lit = items.some((g) => g.lamps.some((l) => l.power > 0))
    const lk = JSON.stringify([
      spec,
      lift,
      items.map((g) => [g.geomKey, g.width, g.z, g.end, g.shape, g.whole, g.lamps]),
    ])
    if (lit && (scene.direct || scene.bounce) && lightKey !== lk) {
      const samples = sources(items, field, true)
      const loc = pass(direct, D)
      gl.uniform2f(loc.response, spec, lift)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.bindVertexArray(vao)
      gl.bufferData(gl.ARRAY_BUFFER, samples, gl.DYNAMIC_DRAW)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, samples.length / 16)
      gl.disable(gl.BLEND)
      gl.bindVertexArray(null)
      lightKey = lk
      bounceKey = null
    }
    if (lit && scene.bounce) {
      if (!bounceKey) {
        const loc = pass(bounce, B)
        gl.uniform1i(loc.directMap, 3)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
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
    const loc = pass(main)
    gl.uniform1i(loc.count, items.length)
    gl.uniform1i(loc.curve, 1)
    gl.uniform1i(loc.meta, 2)
    gl.uniform1i(loc.directMap, 3)
    gl.uniform1i(loc.bounceMap, filter ? 6 : 4)
    gl.uniform2fv(loc.sunDir, sunVector(angle))
    gl.uniform3fv(loc.sunColor, sunColor)
    gl.uniform3f(loc.gain, lit ? scene.direct : 0, lit ? scene.bounce : 0, sun)
    gl.uniform1f(loc.noiseLevel, amp)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    ctx.save()
    ctx.resetTransform()
    ctx.drawImage(layer, 0, 0)
    ctx.restore()
  }
  draw.dispose = () => gl.getExtension('WEBGL_lose_context')?.loseContext()
  return draw
}
