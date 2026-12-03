export type Lamp = { at: number; length: number; power: number; color: string }
export type Actor = {
  enabled: boolean
  shape: 'squircle' | 'circle' | 'glyph'
  x: number
  y: number
  width: number
  height: number
  radius: number
  border: number
  autoWidth: boolean
  contourWidth: number
  contact: 'fill' | 'contour'
  support: 'suspended' | 'backed'
  elevation: number
  curvature: number
  bevel: number
  casts: boolean
  receives: boolean
  lamps: [Lamp, Lamp]
}
export type Scene = { actors: [Actor, Actor]; light: boolean; angle: number; power: number; smooth: boolean }
export const examples = {
  circle: ['Circle', 'Change the diameter of a circular contact under directional light.'],
  squircle: ['Squircle', 'Change the corner radius while the box keeps its dimensions.'],
  glyph: ['Prepared symbol', 'A closed SVG chevron supplies the contact and the track for a travelling light.'],
  contour: ['Contour contact', 'Change the border width to move the inner lip of the ring.'],
  nested: ['Nested rings', 'A smaller recessed ring cuts a channel into a raised rim.'],
  overlap: [
    'Intersecting relief',
    'Slide two contacts through each other and compare the joint with smoothing on and off.',
  ],
  support: ['Fabric support', 'Compare a suspended hollow with the same cut pressed into a backing.'],
  bevel: ['Bevel and curvature', 'Change the straight 45° bevel and the curvature inside the contact.'],
  point: ['One point', 'Move a point source around a shallow groove.'],
  arc: ['One arc', 'Sweep the length from a single point to a complete loop.'],
  twoPoints: ['Two points', 'Move two differently coloured points independently along their tracks.'],
  twoArcs: ['Two arcs', 'Change the start or length of either arc on a wide rim.'],
  global: ['Global illumination', 'Rotate the directional light and vary its power. Both local lights start off.'],
  shadows: [
    'Casters and receivers',
    'Switch the raised contact’s shadow and the lower contact’s response independently.',
  ],
  focus: [
    'Focus and grain',
    'Focus either field. Two short arcs follow the field along the sides of the groove. The grain sits above the canvas.',
  ],
  playground: ['Playground', 'Combine two figures, four independent sources and a shared directional light.'],
} as const
export type Example = keyof typeof examples
export const storySlug = (key: Example) => key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
export function preset(example: Example): Scene {
  const shape = (): Actor => ({
    enabled: true,
    shape: 'squircle',
    x: 50,
    y: 50,
    width: 140,
    height: 108,
    radius: 32,
    border: 12,
    autoWidth: true,
    contourWidth: 6,
    contact: 'fill',
    support: 'suspended',
    elevation: 13,
    curvature: 0,
    bevel: 0,
    casts: true,
    receives: true,
    lamps: [
      { at: 9, length: 0, power: 0, color: '#ffc37c' },
      { at: 58, length: 0, power: 0, color: '#86ddd4' },
    ],
  })
  const a = shape(),
    b = shape()
  b.enabled = false
  const scene: Scene = { actors: [a, b], light: false, angle: 315, power: 1, smooth: false }
  switch (example) {
    case 'circle':
      a.shape = 'circle'
      break
    case 'glyph':
      a.shape = 'glyph'
      a.lamps[0].length = 14
      a.lamps[0].power = 2
      break
    case 'contour':
      Object.assign(a, { shape: 'circle', contact: 'contour', border: 20 })
      break
    case 'nested':
      Object.assign(a, { shape: 'circle', contact: 'contour', width: 160, border: 33 })
      Object.assign(b, {
        enabled: true,
        shape: 'circle',
        contact: 'contour',
        width: 134,
        border: 6,
        elevation: -6,
        support: 'backed',
      })
      break
    case 'overlap':
    case 'shadows':
    case 'playground':
      Object.assign(a, { shape: 'circle', x: 41, y: 44, elevation: 18 })
      Object.assign(b, { enabled: true, x: 60, y: 60, elevation: -6, contact: 'contour', border: 8 })
      if (example === 'playground') {
        a.lamps[0].power = 2
        b.lamps[1].power = 3
        b.lamps[1].length = 14
      }
      break
    case 'support':
    case 'bevel':
      Object.assign(a, { elevation: -12, bevel: 3, support: 'backed' })
      break
    case 'point':
    case 'arc':
    case 'twoPoints':
    case 'twoArcs':
      Object.assign(a, { contact: 'contour', shape: 'circle', elevation: -3, support: 'backed' })
      a.lamps[0].power = 4
      if (example === 'twoArcs' || example === 'twoPoints') a.lamps[1].power = 4
      if (example === 'arc' || example === 'twoArcs') a.lamps[0].length = 22
      if (example === 'twoArcs') a.lamps[1].length = 32
      break
    case 'focus':
      Object.assign(a, {
        width: 204,
        height: 140,
        contact: 'contour',
        border: 2,
        radius: 22,
        elevation: -1,
        support: 'backed',
      })
      for (const lamp of a.lamps) Object.assign(lamp, { length: 6, power: 5, color: '#ffbb72' })
  }
  return scene
}
