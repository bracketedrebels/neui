import { backdropAlbedo, flatCloth } from './overlay.js'
import { cornerExponent } from './geometry.js'
import { lightGrid, classifyFragment, scanFragment, layoutFragment, samplePositionFragment, stencilFragment, probeFragment } from './sampling.js'
import { basisSegments, contourCells, lightInterval, reserveSections } from './light-cache.js'
import { dimensions, hasLocalLight, lineDensity, sourceRadius, sourceTracks, sourceArc, sourceSegments, irradianceSegments } from './scene.js'
import {
  fieldVertex,
  fieldFragment,
  fullVertex,
  composeFragment,
  materialFragment,
  lampVertex,
  lampFragment,
  receiverFragment,
  tileFragment,
  filamentVertex,
  filamentFragment,
  gatherVertex,
  gatherFragment,
  lightComposite,
  displayFragment,
} from './shaders.js'

function program(gl, vertex, fragment, names) {
  const p = gl.createProgram()
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const s = gl.createShader(type)
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s))
    gl.attachShader(p, s)
    gl.deleteShader(s)
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
  return { p, u: Object.fromEntries(names.split(' ').map((k) => [k, gl.getUniformLocation(p, k)])) }
}
// The previous filament is the only nonzero part of this source's full-size
// channel. Clearing its screen-space rectangle also handles a jump across the seam.
function filamentBounds(edges, radius, w, h, width, height) {
  let left = w, top = h, right = 0, bottom = 0
  for (let i = 0; i < edges.length; i += 6) {
    left = Math.min(left, edges[i], edges[i + 2])
    right = Math.max(right, edges[i], edges[i + 2])
    top = Math.min(top, edges[i + 1], edges[i + 3])
    bottom = Math.max(bottom, edges[i + 1], edges[i + 3])
  }
  const x = Math.max(0, Math.floor(((left - radius) * width) / w) - 1)
  const y = Math.max(0, Math.floor(((h - bottom - radius) * height) / h) - 1)
  const x1 = Math.min(width, Math.ceil(((right + radius) * width) / w) + 1)
  const y1 = Math.min(height, Math.ceil(((h - top + radius) * height) / h) + 1)
  return [x, y, Math.max(0, x1 - x), Math.max(0, y1 - y)]
}

export function createSurfaceRenderer(canvas, material, overlay = false, alpha = overlay) {
  const gl = canvas.getContext('webgl2', { alpha, antialias: false, depth: false, stencil: false })
  if (!gl) throw Error('WebGL 2 недоступен')
  const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE)
  const maxAttachment = Math.min(maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))
  const maxViewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS)
  const limitW = Math.min(maxAttachment, maxViewport[0]), limitH = Math.min(maxAttachment, maxViewport[1])
  const floatBuffers = !!gl.getExtension('EXT_color_buffer_float')
  const halfFloat = floatBuffers || !!gl.getExtension('EXT_color_buffer_half_float')
  const shader = (source) =>
    halfFloat ? source.replace('#version 300 es', '#version 300 es\n#define FLOAT_RECEIVERS') : source
  const shared = 'viewport heightScales surface'
  const lit = shared + ' receivers peaks albedo separateCasters shadowField'
  const mount = ' owners elevation power ownerId filamentRadius'
  const compositeUniforms =
    'flatBackground overlayMode maskedReceivers receivers heightScales ceiling albedo baseLight transfer filaments stencil packShift sampleScale displayOrigin grooveBounds spare tint0 tint1 tint2 tint3 hot0 hot1 hot2 hot3'
  // Local-light programs are linked only on first use.
  const linked = []
  function defer(vertex, fragment, names) {
    let compiled
    function get() {
      if (!compiled) {
        compiled = program(gl, vertex, fragment, names)
        linked.push(compiled.p)
      }
      return compiled
    }
    return { get p() { return get().p }, get u() { return get().u } }
  }
  const programs = [
    defer(fieldVertex, fieldFragment, 'viewport heightScale glyphs castersOnly'),
    defer(fullVertex, composeFragment, 'viewport heightScales upField downField soften radius'),
    defer(fullVertex, shader(receiverFragment), shared + ' bounds'),
    defer(fullVertex, tileFragment, shared + ' bounds'),
    defer(fullVertex, shader(materialFragment), lit + ' keyLight keyPower bounds maskedReceivers upOwners downOwners'),
    defer(lampVertex, shader(lampFragment), lit + mount + ' reach arcLength sharedLip terrainMax samplePixels tileOrigin pitch regular'),
    defer(filamentVertex, filamentFragment, shared + mount + ' reach'),
    defer(fullVertex, shader(classifyFragment), 'receivers heightScales pitch'),
    defer(fullVertex, shader(lightComposite), compositeUniforms),
    defer(
      fullVertex,
      shader(lightComposite.replace('#version 300 es', '#version 300 es\n#define LIGHTS_ONLY')),
      compositeUniforms,
    ),
    defer(fullVertex, displayFragment, 'lightMap sampleScale displayOrigin flatBackground overlayMode'),
    defer(gatherVertex, shader(gatherFragment), 'atlas'),
    defer(fullVertex, scanFragment, 'counts stride'),
    defer(fullVertex, layoutFragment, 'counts budget'),
    defer(fullVertex, samplePositionFragment, 'tileLayout screen pitch packedWidth probeMap'),
    defer(fullVertex, shader(stencilFragment), 'receivers heightScales tileLayout pitch screen probeMap regular packedWidth'),
    defer(fullVertex, shader(probeFragment), 'receivers heightScales tileLayout pitch'),
  ]
  const [
    stamp, compose, normalPass, tilePass, shade, lamp, filament, classify, mix, accumulate, display, gather,
    scan, layoutPass, positionsPass, stencilPass, probePass,
  ] = programs
  const inputs = []
  function input(sizes) {
    const vao = gl.createVertexArray(),
      buffer = gl.createBuffer()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    const stride = sizes.reduce((a, b) => a + b) * 4
    let offset = 0
    sizes.forEach((size, i) => {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, offset)
      gl.vertexAttribDivisor(i, 1)
      offset += size * 4
    })
    gl.bindVertexArray(null)
    inputs.push({ vao, buffer })
    return { vao, buffer }
  }
  const stamps = input([4, 4, 4, 4, 4, 4, 4]),
    segments = input([4, 2]),
    radiators = input([4, 2, 1]),
    basisInputs = input([4, 2, 1, 1]),
    tiles = input([2, 3])
  const emptyVao = gl.createVertexArray(),
    glyphTexture = gl.createTexture()
  gl.activeTexture(gl.TEXTURE3)
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, glyphTexture)
  const glyphs = Object.values(material.glyphs)
  const layers = 2 * glyphs.length + glyphs.filter((glyph) => glyph.spanGrid).length
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.R16F, material.fieldSize, material.fieldSize, Math.max(1, layers))
  function uploadGlyph(layer, n, grid) {
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, n, n, 1, gl.RED, gl.FLOAT, grid)
  }
  for (const glyph of glyphs) {
    uploadGlyph(glyph.layer, material.fieldSize, glyph.grid)
    uploadGlyph(glyph.drapeLayer, material.fieldSize, glyph.drapeGrid)
    if (glyph.spanGrid) uploadGlyph(glyph.spanLayer, material.fieldSize, glyph.spanGrid)
  }
  function filter(target, kind) {
    for (const param of [gl.TEXTURE_MAG_FILTER, gl.TEXTURE_MIN_FILTER]) gl.texParameteri(target, param, kind)
    for (const param of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(target, param, gl.CLAMP_TO_EDGE)
  }
  filter(gl.TEXTURE_2D_ARRAY, gl.LINEAR)
  gl.activeTexture(gl.TEXTURE0)
  const targets = Array.from({ length: halfFloat ? 16 : 17 }, () => ({
    tex: gl.createTexture(),
    fb: gl.createFramebuffer(),
  }))
  const [
    raised, recess, relief, receivers, peaks, base, mask, transfer, layout, accumulation, atlas,
    scanA, scanB, samplePixels, stencil, probes, spare,
  ] = targets
  // Create storage only for scenes that opt out of casting. Normal geometry,
  // receiver normals and emitter mounts still use the complete height field.
  const casterRelief = { tex: gl.createTexture(), fb: gl.createFramebuffer() }
  targets.push(casterRelief)
  const depth = gl.createRenderbuffer()
  let width = 0,
    height = 0,
    gridW = 0,
    gridH = 0,
    columns = 0,
    capacity = 0
  let sampling, sampleMode, refinementTimer
  const sections = new Map()
  function allocate(target) {
    if (target.ready) return
    gl.activeTexture(gl.TEXTURE0 + 11)
    gl.bindTexture(gl.TEXTURE_2D, target.tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, target.format, target.w, target.h, 0, target.channels, target.type, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('Буфер рельефа недоступен')
    target.ready = true
  }
  function resize(outputW, outputH, cssW, cssH, scale, crop) {
    if (!crop) {
      if (canvas.width !== outputW) canvas.width = outputW
      if (canvas.height !== outputH) canvas.height = outputH
    }
    const w = Math.min(limitW, Math.round((crop ? outputW : gl.drawingBufferWidth) * scale))
    const h = Math.min(limitH, Math.round((crop ? outputH : gl.drawingBufferHeight) * scale))
    const next = lightGrid(w, h, cssW, cssH, maxTextureSize)
    const { w: gw, h: gh } = next
    if (width === w && height === h && sampling?.pitch === next.pitch) return
    sampling = next
    gridW = gw
    gridH = gh
    // At most 12 MiB of optical history, shared by all shapes and light powers.
    const bytesPerCell = gw * gh * (halfFloat && !floatBuffers ? 8 : 4)
    const maxCells = Math.min(192, Math.floor((12 * 1024 ** 2) / bytesPerCell))
    columns = Math.max(1, Math.min(Math.floor(maxTextureSize / gw), Math.ceil(Math.sqrt(maxCells))))
    const rows = Math.max(1, Math.min(Math.floor(maxTextureSize / gh), Math.floor(maxCells / columns)))
    capacity = columns * rows
    sections.clear()
    width = w
    height = h
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth)
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height)
    gl.activeTexture(gl.TEXTURE0 + 11)
    const rgba8 = [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE]
    const rgba16f = [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT]
    const rgba32ui = [gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT]
    const optical = halfFloat ? rgba16f : [gl.RGB10_A2, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV]
    function storage(group, w, h, [format, channels, type]) {
      for (const target of group) Object.assign(target, { w, h, format, channels, type, ready: false })
    }
    storage([raised, recess, relief, mask, casterRelief], width, height, rgba8)
    storage([base, accumulation], width, height, optical)
    storage([receivers], width, height, halfFloat ? rgba16f : rgba8)
    storage([peaks], Math.ceil(width / 8), Math.ceil(height / 8), rgba8)
    storage(spare ? [transfer, spare] : [transfer], gw, gh, optical)
    storage([atlas], gw * columns, gh * rows, floatBuffers ? [gl.RG16F, gl.RG, gl.HALF_FLOAT] : optical)
    storage([scanA, scanB, layout, probes], sampling.tilesX, sampling.tilesY, rgba32ui)
    storage([samplePixels], gw, gh, [gl.RG32UI, gl.RG_INTEGER, gl.UNSIGNED_INT])
    storage([stencil], width, height, rgba32ui)
    targets.forEach((target, i) => {
      const { tex, fb } = target
      gl.bindTexture(gl.TEXTURE_2D, tex)
      const linear = (target === receivers && halfFloat) || target === mask || target === base
      filter(gl.TEXTURE_2D, linear ? gl.LINEAR : gl.NEAREST)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
      if (i < 2) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth)
      if ([raised, recess, relief, receivers, peaks, base].includes(target)) allocate(target)
    })
    gl.bindTexture(gl.TEXTURE_2D, null)
    gl.viewport(0, 0, width, height)
  }
  const cache = new Map()
  function tracksFor(a) {
    const key = JSON.stringify([
      a.w,
      a.h,
      a.radii,
      a.widths,
      a.rim,
      cornerExponent(a),
      a.glyph?.layer,
      dimensions(a, material).bevel,
    ])
    if (cache.has(key)) return cache.get(key)
    const tracks = sourceTracks(a, material)
    if (cache.size >= 64) cache.delete(cache.keys().next().value)
    cache.set(key, tracks)
    return tracks
  }
  function bind(unit, target) {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, target?.tex ?? null)
  }
  const slots = []
  const contours = new WeakMap()
  let nextTrack = 0
  let lastKey, lastField, presentFrame, latestCrop
  function sameBatch(previous, current) {
    return previous.length === current.length && previous.every((value, i) => value === current[i])
  }
  function draw(actors, w, h, { dpr = 1, smooth = false, angle = 320, backdrop = 0xffffff, keyPower = 1, crop } = {}) {
    const albedo = backdropAlbedo(backdrop)
    clearTimeout(refinementTimer)
    if (!(w > 0 && h > 0)) return
    const ratio = Math.min(2, dpr, limitW / w, limitH / h)
    const outputW = Math.max(1, Math.round(w * ratio)), outputH = Math.max(1, Math.round(h * ratio))
    // A deeply recessed, narrow lip can cover only a fraction of a screen pixel.
    // Extra receiver samples are stationary in the top-down camera and survive light edits.
    const groove = [w, h, 0, 0]
    for (const a of actors) {
      if (!(a.backed && a.rim && a.e < 0 && a.widths.some((v) => v > 0 && v * ratio <= 6))) continue
      const halfW = a.w / 2 + 4, halfH = a.h / 2 + 4
      if (a.x + halfW <= 0 || a.x - halfW >= w || a.y + halfH <= 0 || a.y - halfH >= h) continue
      groove[0] = Math.min(groove[0], a.x - halfW)
      groove[1] = Math.min(groove[1], a.y - halfH)
      groove[2] = Math.max(groove[2], a.x + halfW)
      groove[3] = Math.max(groove[3], a.y + halfH)
    }
    const narrow = groove[0] < groove[2] && groove[1] < groove[3]
    // Bound the *additional* full-scene texels; large monitors retain fractional
    // sampling density rather than losing all antialiasing at a size threshold.
    const sampleScale = narrow ? Math.min(2, Math.sqrt(1 + 1440000 / (outputW * outputH))) : 1
    resize(outputW, outputH, w, h, sampleScale, crop)
    latestCrop = crop
    // Each lighting path leaves its final textures and sampler bindings resident.
    // Panning a borrowed canvas only changes which texels the final pass reads.
    function presentWith(pass) {
      return (view) => {
        latestCrop = view
        const dw = gl.drawingBufferWidth, dh = gl.drawingBufferHeight
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.viewport(0, 0, dw, dh)
        gl.useProgram(pass.p)
        gl.uniform2f(pass.u.sampleScale, view ? width * view.w / (w * dw) : width / dw,
          view ? height * view.h / (h * dh) : height / dh)
        gl.uniform2f(pass.u.displayOrigin, view ? view.x * width / w : 0, view ? (h - view.y - view.h) * height / h : 0)
        full()
        gl.bindVertexArray(null)
      }
    }
    gl.viewport(0, 0, width, height)
    const batches = [[], []],
      scales = [1, 1]
    let separateCasters = false, maskedReceivers = false
    const bounds = [w, h, 0, 0]
    actors.forEach((a, i) => {
      if (!a.e) return
      separateCasters ||= a.castShadow === false
      maskedReceivers ||= a.receiveLight === false
      const side = Number(a.e < 0),
        { span, bevel } = dimensions(a, material)
      bounds[0] = Math.min(bounds[0], a.x - a.w / 2 - span - 3)
      bounds[1] = Math.min(bounds[1], a.y - a.h / 2 - span - 3)
      bounds[2] = Math.max(bounds[2], a.x + a.w / 2 + span + 3)
      bounds[3] = Math.max(bounds[3], a.y + a.h / 2 + span + 3)
      const peak = Math.abs(a.e) * (1 + Math.abs(a.curve) * material.maxFaceCurvature)
      scales[side] = Math.max(scales[side], peak)
      const sameRadii = a.radii.every(([x, y]) => x === a.radii[0][0] && y === a.radii[0][1])
      const sameWidths = a.widths.every((value) => value === a.widths[0])
      batches[side].push(
        a.x,
        a.y,
        a.w / 2,
        a.h / 2,
        ...a.radii.map((p) => p[0]),
        ...a.radii.map((p) => p[1]),
        ...a.widths,
        a.e,
        +a.rim,
        +a.backed,
        cornerExponent(a),
        bevel,
        span,
        a.curve,
        material.maxFaceCurvature,
        i % 256 + (a.receiveLight === false ? 256 : 0) + (a.castShadow === false ? 512 : 0),
        a.glyph?.layer ?? -1,
        a.glyph ? a.glyph.spanLayer ?? a.glyph.layer : +sameRadii,
        a.glyph ? a.glyph.drapeLayer : +sameWidths,
      )
    })
    function use(pass) {
      gl.useProgram(pass.p)
      if (pass.u.overlayMode) {
        gl.uniform1i(pass.u.overlayMode, overlay)
        if (overlay) gl.uniform3fv(pass.u.flatBackground, flatCloth(albedo, keyPower))
      }
      if (pass.u.viewport) gl.uniform2f(pass.u.viewport, w, h)
      if (pass.u.heightScales) gl.uniform2f(pass.u.heightScales, ...scales)
      if (pass.u.bounds) gl.uniform4f(pass.u.bounds, ...bounds)
      if (pass.u.separateCasters) {
        gl.uniform1i(pass.u.separateCasters, separateCasters)
        gl.uniform1i(pass.u.shadowField, 15)
      }
      if (pass.u.maskedReceivers) gl.uniform1i(pass.u.maskedReceivers, maskedReceivers)
      if (pass.u.albedo) gl.uniform3fv(pass.u.albedo, albedo)
    }
    function instances(buf, values, stride) {
      gl.bindVertexArray(buf.vao)
      gl.bindBuffer(gl.ARRAY_BUFFER, buf.buffer)
      gl.bufferData(gl.ARRAY_BUFFER, values, gl.DYNAMIC_DRAW)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, values.length / stride)
    }
    function full() {
      gl.bindVertexArray(emptyVao)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    gl.disable(gl.DITHER)
    gl.disable(gl.BLEND)
    gl.disable(gl.SCISSOR_TEST)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.GREATER)
    gl.clearDepth(0)
    gl.clearColor(0, 0, 0, 0)
    function surfacePass(pass) {
      use(pass)
      gl.uniform1i(pass.u.surface, 0)
      if (pass.u.receivers) gl.uniform1i(pass.u.receivers, 1)
      if (pass.u.peaks) gl.uniform1i(pass.u.peaks, 2)
    }
    const dirty =
      !lastField ||
      lastField.w !== w ||
      lastField.h !== h ||
      lastField.width !== width ||
      lastField.height !== height ||
      lastField.smooth !== smooth ||
      !sameBatch(lastField.batches[0], batches[0]) ||
      !sameBatch(lastField.batches[1], batches[1])
    const changingTerrain = dirty && actors.length > 4 && lastField?.actorCount > 4
    const regular = changingTerrain && actors.length >= 64 && lastField.actorCount >= 64
    function renderHeight(target, onlyCasters) {
      gl.enable(gl.DEPTH_TEST)
      bind(0, null)
      bind(1, null)
      use(stamp)
      gl.uniform1i(stamp.u.glyphs, 3)
      gl.uniform1i(stamp.u.castersOnly, onlyCasters)
      batches.forEach((data, i) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, targets[i].fb)
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
        gl.uniform1f(stamp.u.heightScale, scales[i])
        if (data.length) instances(stamps, new Float32Array(data), 28)
      })
      gl.disable(gl.DEPTH_TEST)
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb)
      bind(0, targets[0])
      bind(1, targets[1])
      use(compose)
      gl.uniform1i(compose.u.upField, 0)
      gl.uniform1i(compose.u.downField, 1)
      gl.uniform1i(compose.u.soften, smooth)
      gl.uniform1f(compose.u.radius, 2.4 + 4.5 * material.tension)
      full()
    }
    if (dirty) {
      if (separateCasters) {
        allocate(casterRelief)
        renderHeight(casterRelief, true)
      }
      renderHeight(relief, false)
      bind(0, relief)
      bind(1, null)
      bind(2, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, receivers.fb)
      surfacePass(normalPass)
      full()
      gl.bindFramebuffer(gl.FRAMEBUFFER, peaks.fb)
      gl.viewport(0, 0, Math.ceil(width / 8), Math.ceil(height / 8))
      bind(0, separateCasters ? casterRelief : relief)
      surfacePass(tilePass)
      full()
      gl.viewport(0, 0, width, height)
      sampleMode = undefined
      lastField = { w, h, width, height, smooth, batches, actorCount: actors.length }
    }
    gl.disable(gl.DEPTH_TEST)
    const desiredMode = regular ? 'regular' : 'adaptive'
    const rebuildSamples = sampleMode !== desiredMode && actors.some(hasLocalLight)
    if (rebuildSamples) {
      for (const target of [mask, transfer, layout, scanA, scanB, samplePixels, stencil, probes, spare])
        if (target) allocate(target)
      const { pitch, tilesX, tilesY } = sampling
      gl.viewport(0, 0, tilesX, tilesY)
      bind(1, receivers)
      if (!regular) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, scanA.fb)
        use(classify)
        gl.uniform1i(classify.u.receivers, 1)
        gl.uniform1i(classify.u.pitch, pitch)
        full()
        let from = scanA, to = scanB
        use(scan)
        gl.uniform1i(scan.u.counts, 12)
        for (let stride = 1; stride < tilesX * tilesY; stride *= 4) {
          bind(12, from)
          gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb)
          gl.uniform1i(scan.u.stride, stride)
          full()
          const previous = from
          from = to
          to = previous
        }
        bind(12, from)
        gl.bindFramebuffer(gl.FRAMEBUFFER, layout.fb)
        use(layoutPass)
        gl.uniform1i(layoutPass.u.counts, 12)
        gl.uniform1i(layoutPass.u.budget, gridW * gridH)
        full()
        bind(12, layout)
        gl.bindFramebuffer(gl.FRAMEBUFFER, probes.fb)
        use(probePass)
        gl.uniform1i(probePass.u.tileLayout, 12)
        gl.uniform1i(probePass.u.receivers, 1)
        gl.uniform1i(probePass.u.pitch, pitch)
        full()
      }
      bind(12, layout)
      bind(14, probes)
      if (!regular) {
        gl.viewport(0, 0, gridW, gridH)
        gl.bindFramebuffer(gl.FRAMEBUFFER, samplePixels.fb)
        use(positionsPass)
        gl.uniform1i(positionsPass.u.probeMap, 14)
        gl.uniform1i(positionsPass.u.tileLayout, 12)
        gl.uniform2i(positionsPass.u.screen, width, height)
        gl.uniform1i(positionsPass.u.pitch, pitch)
        gl.uniform1i(positionsPass.u.packedWidth, gridW)
        full()
      }
      gl.viewport(0, 0, width, height)
      gl.bindFramebuffer(gl.FRAMEBUFFER, stencil.fb)
      use(stencilPass)
      gl.uniform1i(stencilPass.u.packedWidth, gridW)
      gl.uniform1i(stencilPass.u.regular, Boolean(regular))
      gl.uniform1i(stencilPass.u.probeMap, 14)
      gl.uniform2i(stencilPass.u.screen, width, height)
      gl.uniform1i(stencilPass.u.tileLayout, 12)
      gl.uniform1i(stencilPass.u.receivers, 1)
      gl.uniform1i(stencilPass.u.pitch, pitch)
      full()
      sampleMode = desiredMode
      if (regular) {
        // A stopped crowd receives the same reconstruction as a static scene,
        // even in on-demand hosts which submit no frame after the last edit.
        refinementTimer = setTimeout(() => {
          if (!gl.isContextLost()) draw(actors, w, h, { dpr, smooth, angle, backdrop, keyPower, crop: latestCrop })
        }, 140)
      }
    }
    bind(0, relief)
    bind(1, receivers)
    bind(2, peaks)
    bind(15, separateCasters ? casterRelief : relief)
    const changedAlbedo = lastKey && lastKey.backdrop !== backdrop
    if (dirty || !lastKey || angle !== lastKey.angle || keyPower !== lastKey.keyPower || changedAlbedo) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, base.fb)
      surfacePass(shade)
      gl.uniform1i(shade.u.upOwners, 4)
      gl.uniform1i(shade.u.downOwners, 6)
      bind(4, raised)
      bind(6, recess)
      const rad = (angle * Math.PI) / 180
      gl.uniform2f(shade.u.keyLight, Math.sin(rad), -Math.cos(rad))
      gl.uniform1f(shade.u.keyPower, Math.max(0, keyPower))
      full()
      lastKey = { angle, keyPower, backdrop }
    }

    const lights = []
    actors.forEach((a, id) => {
      for (const [index, source] of a.sources.entries()) {
        if (source.power <= 0) continue
        const radius = sourceRadius(source)
        if (radius === 0) continue
        const track = tracksFor(a)[index]
        if (track) lights.push({ a, id, source, track, radius })
      }
    })
    // The usual pair of actors fits four independent monochrome maps in RGBA.
    // Additional groups use the same bounded scratch storage and accumulate in linear light.
    const grouped = lights.length > 4
    if (dirty || rebuildSamples || changedAlbedo) sections.clear()
    if (dirty || rebuildSamples || changedAlbedo || grouped) slots.length = 0
    if (grouped) {
      allocate(accumulation)
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, base.fb)
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, accumulation.fb)
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    }
    function writeLane(index) {
      gl.colorMask(index === 0, index === 1, index === 2, index === 3)
    }
    function updateLight({ a, id, source, track, radius }, slot) {
      const { power, length } = source
      const at = length === 1 ? 0 : source.at
      const previous = slots[slot]
      if (
        previous &&
        previous.track === track &&
        previous.id === id &&
        previous.x === a.x &&
        previous.y === a.y &&
        previous.e === a.e &&
        previous.power === power &&
        previous.radius === radius &&
        previous.at === at &&
        previous.length === length
      )
        return
      const arc = sourceArc(track, source)
      const edges = sourceSegments(a, arc)
      const sourceUniforms = (pass, reach) => {
        surfacePass(pass)
        gl.uniform1i(pass.u.owners, 4)
        gl.uniform1f(pass.u.ownerId, id % 256)
        gl.uniform1f(pass.u.power, power)
        gl.uniform1f(pass.u.elevation, a.e)
        gl.uniform1f(pass.u.filamentRadius, radius)
        gl.uniform1f(pass.u.reach, reach)
      }
      bind(4, a.e < 0 ? recess : raised)
      const fourthFixed = !halfFloat && slot === 3
      const diffuseTarget = fourthFixed ? spare : transfer
      const lane = fourthFixed ? 0 : slot
      const reach = Math.min(Math.hypot(w, h), 100 + 77 * Math.sqrt(power))
      function diffusePass() {
        sourceUniforms(lamp, reach)
        bind(13, samplePixels)
        gl.uniform1i(lamp.u.samplePixels, 13)
        gl.uniform1i(lamp.u.regular, Boolean(regular))
        gl.uniform1i(lamp.u.pitch, sampling.pitch)
        gl.uniform1i(lamp.u.sharedLip, track.sharedLip)
        gl.uniform1f(lamp.u.terrainMax, batches[0].length ? scales[0] : 0)
      }
      gl.enable(gl.BLEND)
      gl.blendEquation(gl.FUNC_ADD)
      gl.blendFunc(gl.ONE, halfFloat ? gl.ONE : gl.ONE_MINUS_SRC_COLOR)
      // Above this arc length the emitter's angular aperture is fully open.
      // Its remaining dependence on arc length is a single linear power density.
      let pieces
      if (!changingTerrain && arc.length >= Math.max(24, 6 * radius)) {
        if (!contours.has(track)) contours.set(track, { id: ++nextTrack, cells: contourCells(track.path) })
        pieces = lightInterval(contours.get(track).cells, at, length)
      }
      const cached = pieces && pieces.length <= capacity
      const tileList = []
      if (cached) {
        const prefix = [contours.get(track).id, id, a.x, a.y, a.e, power, radius].join('/') + '/'
        const keys = pieces.map(({ cell }) => prefix + cell.index)
        const reserved = reserveSections(sections, capacity, keys)
        allocate(atlas)
        bind(10, null)
        gl.bindFramebuffer(gl.FRAMEBUFFER, atlas.fb)
        gl.colorMask(true, true, true, true)
        diffusePass()
        for (const [j, { cell, left, right, moment }] of pieces.entries()) {
          const tile = reserved[j]
          const x = (tile.index % columns) * gridW,
            y = Math.floor(tile.index / columns) * gridH
          if (tile.fresh) {
            gl.uniform2i(lamp.u.tileOrigin, x, y)
            gl.viewport(x, y, gridW, gridH)
            gl.enable(gl.SCISSOR_TEST)
            gl.scissor(x, y, gridW, gridH)
            gl.clear(gl.COLOR_BUFFER_BIT)
            gl.uniform1f(lamp.u.arcLength, arc.length)
            const values = basisSegments(a, track, cell)
            if (values.length) instances(basisInputs, values, 8)
          }
          const scale = lineDensity(arc.length) / lineDensity(cell.span / 2)
          tileList.push(x, y, left * scale, right * scale, moment * scale)
        }
        gl.disable(gl.SCISSOR_TEST)
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, diffuseTarget.fb)
      gl.viewport(0, 0, regular ? sampling.tilesX : gridW, regular ? sampling.tilesY : gridH)
      writeLane(lane)
      gl.clear(gl.COLOR_BUFFER_BIT)
      if (cached) {
        bind(10, atlas)
        use(gather)
        gl.uniform1i(gather.u.atlas, 10)
        instances(tiles, new Float32Array(tileList), 5)
      } else {
        diffusePass()
        gl.uniform2i(lamp.u.tileOrigin, 0, 0)
        gl.uniform1f(lamp.u.arcLength, arc.length)
        const values = irradianceSegments(a, arc)
        if (values.length) instances(radiators, values, 7)
      }

      gl.viewport(0, 0, width, height)
      gl.bindFramebuffer(gl.FRAMEBUFFER, mask.fb)
      writeLane(slot)
      if (previous?.footprint) {
        gl.enable(gl.SCISSOR_TEST)
        gl.scissor(...previous.footprint)
      }
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.disable(gl.SCISSOR_TEST)
      gl.blendEquation(gl.MAX)
      gl.blendFunc(gl.ONE, gl.ONE)
      const coreReach = radius + 0.65 * Math.max(w / width, h / height)
      sourceUniforms(filament, coreReach)
      if (edges.length) instances(segments, edges, 6)
      gl.colorMask(true, true, true, true)
      gl.disable(gl.BLEND)
      const footprint = filamentBounds(edges, coreReach, w, h, width, height)
      slots[slot] = { track, id, x: a.x, y: a.y, e: a.e, power, radius, at, length, footprint }
    }
    for (let first = 0; first < lights.length; first += 4) {
      const group = lights.slice(first, first + 4)
      group.forEach(updateLight)
      const pass = grouped ? accumulate : mix
      gl.bindFramebuffer(gl.FRAMEBUFFER, grouped ? accumulation.fb : null)
      use(pass)
      if (grouped) gl.uniform2f(pass.u.sampleScale, 1, 1)
      if (!grouped && narrow) {
        gl.uniform4f(pass.u.grooveBounds, groove[0] * width / w, (h - groove[3]) * height / h,
          groove[2] * width / w, (h - groove[1]) * height / h)
      }
      bind(5, base)
      bind(6, transfer)
      bind(7, mask)
      bind(8, stencil)
      gl.uniform1i(pass.u.receivers, 1)
      const ceiling = group.map(
        ({ a, radius }) => a.e + (a.e <= 0 && batches[0].length ? scales[0] : 0) + radius,
      )
      while (ceiling.length < 4) ceiling.push(0)
      gl.uniform4f(pass.u.ceiling, ...ceiling)
      gl.uniform1i(pass.u.baseLight, 5)
      gl.uniform1i(pass.u.transfer, 6)
      gl.uniform1i(pass.u.filaments, 7)
      gl.uniform1i(pass.u.stencil, 8)
      gl.uniform1i(pass.u.packShift, Math.log2(gridW))
      if (!halfFloat) {
        bind(9, spare)
        gl.uniform1i(pass.u.spare, 9)
      }
      for (let slot = 0; slot < 4; slot++) {
        const source = group[slot]?.source
        const tint = source
          ? source.color.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
          : [0, 0, 0]
        gl.uniform3fv(pass.u['tint' + slot], tint)
        gl.uniform3fv(pass.u['hot' + slot], source ? tint.map((v) => 1 - Math.exp(-3.2 * source.power * v)) : tint)
      }
      if (grouped) {
        gl.enable(gl.BLEND)
        gl.blendEquation(gl.FUNC_ADD)
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR)
        full()
        gl.disable(gl.BLEND)
      } else {
        presentFrame = presentWith(pass)
      }
    }
    if (!lights.length || grouped) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      bind(5, grouped ? accumulation : base)
      use(display)
      gl.uniform1i(display.u.lightMap, 5)
      presentFrame = presentWith(display)
    }
    presentFrame(crop)
    if (grouped) slots.length = 0
    gl.activeTexture(gl.TEXTURE0)
    gl.bindVertexArray(null)
  }
  function dispose(clear = false) {
    clearTimeout(refinementTimer)
    if (clear && !gl.isContextLost()) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.disable(gl.SCISSOR_TEST)
      gl.colorMask(true, true, true, true)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
    }
    linked.forEach(p => gl.deleteProgram(p))
    targets.forEach((x) => {
      gl.deleteFramebuffer(x.fb)
      gl.deleteTexture(x.tex)
    })
    inputs.forEach((x) => {
      gl.deleteVertexArray(x.vao)
      gl.deleteBuffer(x.buffer)
    })
    gl.deleteRenderbuffer(depth)
    gl.deleteTexture(glyphTexture)
    gl.deleteVertexArray(emptyVao)
    cache.clear()
    sections.clear()
    slots.length = 0
  }
  return { gl, draw, present: crop => presentFrame?.(crop), dispose }
}
