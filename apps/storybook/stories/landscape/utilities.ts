import type { CSSProperties } from 'react'
import type { Actor, Example, Scene } from './scenes'

// Keep complete class names in source so Tailwind can discover every candidate.
export type Utility = readonly [className: string, value?: string | number]
type Bindings = Record<string, Utility>
export function figureUtilities(a: Actor) {
  return {
    actor: ['neui-landscape'],
    x: ['left-(--x)', a.x + '%'],
    y: ['top-(--y)', a.y + '%'],
    width: ['w-(--width)', a.width + 'px'],
    height: a.shape === 'squircle' ? ['h-(--height)', a.height + 'px'] : ['aspect-square'],
    radius: a.shape === 'circle' ? ['rounded-full'] : ['rounded-(--radius)', a.radius + 'px'],
    border: ['border-(length:--border-width)', a.border + 'px'],
    glyph: [a.shape === 'glyph' ? 'neui-glyph-[chevron]' : 'neui-glyph-none'],
    contact: [a.contact === 'contour' ? 'neui-contact-contour' : 'neui-contact-fill'],
    thickness: a.autoWidth ? ['neui-contour-width-auto'] : ['neui-contour-width-(--thickness)', a.contourWidth + 'px'],
    support: [a.support === 'backed' ? 'neui-support-backed' : 'neui-support-suspended'],
    elevation: ['neui-elevation-(--value)', a.elevation + 'px'],
    curvature: ['neui-face-curvature-(--curve)', a.curvature],
    bevel: ['neui-bevel-(--bevel)', a.bevel + 'px'],
    ...(a.casts && { casts: ['neui-cast-shadow'] as const }),
    ...(a.receives && { receives: ['neui-receive-light'] as const }),
    at: ['neui-light-at-(--start)', a.lamps[0].at + '%'],
    length: ['neui-light-length-(--length)', a.lamps[0].length + '%'],
    sourceWidth: a.lamps[0].width === undefined
      ? ['neui-light-width-auto']
      : ['neui-light-width-(--source-width)', a.lamps[0].width + 'px'],
    power: ['neui-light-strength-(--power)', a.lamps[0].power],
    color: ['neui-light-color-(--color-a)', a.lamps[0].color],
    at2: ['neui-light-at-2-(--start-b)', a.lamps[1].at + '%'],
    length2: ['neui-light-length-2-(--length-b)', a.lamps[1].length + '%'],
    sourceWidth2: a.lamps[1].width === undefined
      ? ['neui-light-width-2-auto']
      : ['neui-light-width-2-(--source-width-b)', a.lamps[1].width + 'px'],
    power2: ['neui-light-strength-2-(--power-b)', a.lamps[1].power],
    color2: ['neui-light-color-2-(--color-b)', a.lamps[1].color],
  } as const satisfies Bindings
}
export function sceneUtilities(scene: Scene) {
  return {
    angle: ['neui-global-light-angle-(--direction)', scene.angle + 'deg'],
    globalPower: ['neui-global-light-power-(--key-power)', scene.power],
    smooth: [scene.smooth ? 'neui-smooth-joints-on' : 'neui-smooth-joints-off'],
    cloth: [scene.light ? 'neui-cloth-theme-light' : 'neui-cloth-theme-dark'],
  } as const satisfies Bindings
}
export function variableName(className: string) {
  return className.match(/(--[\w-]+)\)$/)?.[1]
}
export function attributes(bindings: Bindings) {
  const values = Object.values(bindings)
  const style: CSSProperties & Record<string, string | number> = {}
  for (const [name, value] of values) {
    const variable = variableName(name)
    if (variable && value !== undefined) style[variable] = value
  }
  return { className: values.map(([name]) => name).join(' '), style }
}
type Key = keyof ReturnType<typeof figureUtilities> | keyof ReturnType<typeof sceneUtilities>
export const highlights: Record<Example, readonly Key[]> = {
  circle: ['width', 'height', 'radius', 'elevation'],
  squircle: ['radius', 'elevation'],
  glyph: ['glyph', 'width', 'height', 'at'],
  contour: ['contact', 'border', 'thickness'],
  nested: ['contact', 'elevation', 'x'],
  overlap: ['x', 'elevation', 'smooth'],
  support: ['support', 'elevation'],
  bevel: ['elevation', 'bevel', 'curvature'],
  point: ['at', 'length', 'power'],
  arc: ['at', 'length', 'power'],
  twoPoints: ['at', 'at2', 'length', 'length2'],
  twoArcs: ['at', 'length', 'at2', 'length2'],
  global: ['angle', 'globalPower', 'cloth'],
  shadows: ['casts', 'receives'],
  playground: ['elevation', 'at', 'at2', 'angle'],
}
