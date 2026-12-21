import { Blob, Buffer, Face, Font, shape } from 'harfbuzzjs'
import fontURL from './ubuntu-sans.ttf?url'
import { centerline } from './thin.js'

const response = await fetch(fontURL)
if (!response.ok) throw Error('Could not load Landscape font')
const data = await response.arrayBuffer()
const face = new Face(new Blob(data))
const font = new Font(face)
const cssFont = new FontFace('Ubuntu Sans', data, { weight: '100' })
document.fonts.add(await cssFont.load())
const outlines = new Map()

export function textPath(el, method, dots) {
  const style = getComputedStyle(el)
  const size = parseFloat(style.fontSize)
  const scale = size / face.upem
  const spacing = parseFloat(style.letterSpacing) || 0
  const baseline = el.getBoundingClientRect().height / 2 + size * 0.35
  const buffer = new Buffer()
  buffer.addText(el.textContent)
  buffer.guessSegmentProperties()
  shape(font, buffer)
  let pen = 0
  const paths = []
  for (const { codepoint, xAdvance, xOffset, yOffset } of buffer.getGlyphInfosAndPositions()) {
    if (!outlines.has(codepoint)) outlines.set(codepoint, font.glyphToJson(codepoint))
    const path = outlines
      .get(codepoint)
      .map(
        ({ type, values }) =>
          type +
          values
            .map((value, i) =>
              (i % 2 ? baseline - (value + yOffset) * scale : pen + (value + xOffset) * scale).toFixed(3),
            )
            .join(' '),
      )
      .join(' ')
    if (path) paths.push(path)
    pen += xAdvance * scale + spacing
  }
  return method === 'skeleton' ? centerline(paths, dots) : paths.join(' ')
}
