// Record the actual WebGL2 renderer's calls; run.py submits them to EGL/GLES3.
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'

const [directory, mode, tracePath] = process.argv.slice(2)
const { createSurfaceRenderer } = await import(pathToFileURL(join(directory, 'renderer.js')))
const material = { fieldSize: 1, tension: .58, maxFaceCurvature: .55, glyphs: {} }
const w = 364, h = 236, canvas = { width: w, height: h }, result = {}
// The replay context is ES3 with color-buffer floats. Opaque handles are resolved
// to native object IDs and uniform locations when each trace is submitted.
const enums = {
  RGBA16F: 0x881a,
  HALF_FLOAT: 0x140b,
  RGB10_A2: 0x8059,
  UNSIGNED_INT_2_10_10_10_REV: 0x8368,
  ONE_MINUS_SRC_COLOR: 0x301,
  VERTEX_SHADER: 0x8B31,
  FRAGMENT_SHADER: 0x8b30,
  COMPILE_STATUS: 0x8b81,
  LINK_STATUS: 0x8b82,
  ARRAY_BUFFER: 0x8892,
  FLOAT: 0x1406,
  TEXTURE0: 0x84c0,
  TEXTURE3: 0x84c3,
  TEXTURE_2D_ARRAY: 0x8c1a,
  R16F: 0x822d,
  RED: 0x1903,
  TEXTURE_MAG_FILTER: 0x2800,
  TEXTURE_MIN_FILTER: 0x2801,
  TEXTURE_WRAP_S: 0x2802,
  TEXTURE_WRAP_T: 0x2803,
  CLAMP_TO_EDGE: 0x812f,
  LINEAR: 0x2601,
  NEAREST: 0x2600,
  RENDERBUFFER: 0x8d41,
  DEPTH_COMPONENT16: 0x81a5,
  TEXTURE_2D: 0xde1,
  RGBA8: 0x8058,
  RGBA: 0x1908,
  UNSIGNED_BYTE: 0x1401,
  FRAMEBUFFER: 0x8d40,
  COLOR_ATTACHMENT0: 0x8ce0,
  DEPTH_ATTACHMENT: 0x8d00,
  FRAMEBUFFER_COMPLETE: 0x8cd5,
  MAX_TEXTURE_SIZE: 0xd33,
  DYNAMIC_DRAW: 0x88e8,
  TRIANGLE_STRIP: 5,
  TRIANGLES: 4,
  DITHER: 0xbd0,
  BLEND: 0xbe2,
  SCISSOR_TEST: 0xc11,
  DEPTH_TEST: 0xb71,
  GREATER: 0x204,
  COLOR_BUFFER_BIT: 0x4000,
  DEPTH_BUFFER_BIT: 0x100,
  MAX: 0x8008,
  ONE: 1,
  FUNC_ADD: 0x8006,
  SRC_ALPHA: 0x302,
  ONE_MINUS_SRC_ALPHA: 0x303,
  MAX_RENDERBUFFER_SIZE: 0x84e8,
  MAX_VIEWPORT_DIMS: 0x0d3a,
  RGBA32UI: 0x8D70,
  RG32UI: 0x823C,
  RG_INTEGER: 0x8228,
  RGBA_INTEGER: 0x8d99,
  UNSIGNED_INT: 0x1405,
  STATIC_DRAW: 0x88E4,
  R8: 0x8229,
  RG8: 0x822b,
  RG16F: 0x822f,
  RG: 0x8227,
  READ_FRAMEBUFFER: 0x8ca8,
  DRAW_FRAMEBUFFER: 0x8ca9,
  ZERO: 0,
  COLOR: 0x1800,
  TEXTURE1: 0x84c1,
}
let seq = 0
let commands = []
function recordValue(value) {
  if (!ArrayBuffer.isView(value)) return value
  const bytes = Buffer.from(value.buffer, value.byteOffset, value.byteLength)
  return { f: bytes.toString('base64') }
}
const gl = new Proxy({}, {
  get(_, method) {
    if (method === 'drawingBufferWidth') return canvas.width
    if (method === 'drawingBufferHeight') return canvas.height
    if (method in enums) return enums[method]
    if (method.toUpperCase() === method) throw new Error('Unsupported GLES enum: ' + method)
    return (...args) => {
      if (method === 'getExtension') return args[0] === 'EXT_color_buffer_float' ? {} : null
      if (method === 'getParameter') return args[0] === enums.MAX_VIEWPORT_DIMS ? [16384, 16384] : 16384
      const returnsHandle = method.startsWith('create') || method === 'getUniformLocation'
      const handle = returnsHandle ? { r: ++seq } : null
      commands.push([method, handle?.r ?? 0, ...args.map(recordValue)])
      if (method === 'getShaderParameter' || method === 'getProgramParameter') return true
      if (method === 'checkFramebufferStatus') return enums.FRAMEBUFFER_COMPLETE
      return handle
    }
  },
})

canvas.getContext = () => gl
function save(key) { result[key] = commands; commands = [] }
const renderer = createSurfaceRenderer(canvas, material, true)
save('setup')

const arc = (at, length, power, color) => ({ at, length, power, color })
function ring(x, y, d, width, e, sources) {
  return { x, y, w: d, h: d, radii: Array(4).fill([d / 2,d / 2]), widths: Array(4).fill(width),
    e, bevel: 2, curve: -.2, backed: false, rim: true, cornerExponent: 2, sources }
}
const frames = 48
// One whole revolution warms every source section. Repeating the exact trajectory
// makes the warm optical-cache workload identical for both normal strategies.
for (let frame=0; frame<frames*2; frame++) {
  const phase = frame % frames / frames
  const at = mode === 'arc' ? phase : 0
  const elevation = mode === 'geometry' ? Math.sin(2*Math.PI*phase)*3 : 0
  const off = arc(0,0,0,[0,0,0])
  const shapes = [
    ring(148,106,144,16,14+elevation, [arc((.2+at)%1,.22,4,[1,.72,.44]),off]),
    ring(205,141,111,12,-7, [arc((.74-at+1)%1,.3,3.8,[.4,.84,1]),off]),
  ]
  renderer.draw(shapes,w,h,{dpr:1,smooth:false,angle:315,keyPower:1})
  save('frame'+frame)
}
writeFileSync(tracePath, JSON.stringify(result))
