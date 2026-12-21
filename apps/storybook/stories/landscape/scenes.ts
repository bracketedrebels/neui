type Values = Record<string, string>
export type Scene = {
  title: string
  subject: 'text' | 'box' | 'line' | 'split' | 'loop' | 'pair'
  target: [number, number]
  focus: string
  defaults: Values
  controls: string[]
}
const lamp = { 'lamp-1-power': '1.4', 'lamp-1-color': '#ffbf74', 'lamp-1-r': '62px', 'lamp-1-len': '100%' }
const relief = { elevation: '4', width: '12px', bevel: '2px', edge: '100%' }
const groove = { ...relief, ...lamp, elevation: '-4', 'lamp-1-in': '4%', 'lamp-1-out': '100%' }
const cyan = { 'lamp-2-power': '1.8', 'lamp-2-color': '#65e7da', 'lamp-2-at': '50%', 'lamp-2-len': '50%' }
export const scenes = {
  ink: {
    title: 'Writing with light',
    subject: 'text',
    target: [0.205, 0.59],
    focus: 'Look at the valley of the w. Compare the two edges of an outline with the single stroke of a skeleton.',
    defaults: {
      ...groove,
      'lamp-1-in': '100%',
      'lamp-1-out': '100%',
      source: 'text',
      'text-method': 'skeleton',
      width: '7px',
      edge: '0%',
      bevel: '0px',
      end: '22px',
      shape: '-1.5',
      'end-scope': 'stroke',
      'lamp-1-offset': '-3px',
      'lamp-1-w': '1.5px',
      'lamp-1-color': '#ffb96a',
      'lamp-1-power': '3.35',
      'lamp-1-r': '44px',
      lift: '4px',
      direct: '1.75',
      bounce: '0.6',
    },
    controls: ['text-method', 'width', 'lamp-1-power', 'lamp-1-len'],
  },
  support: {
    title: 'From border to support',
    subject: 'box',
    target: [0.32, 0.25],
    focus:
      'The faint blue line is the DOM border. With automatic width, the relief follows its thickness. Switch off the support to isolate the border.',
    defaults: {
      source: 'shape',
      enabled: 'on',
      elevation: '5',
      width: 'auto',
      'border-width': '6px',
      'border-radius': '32px',
    },
    controls: ['enabled', 'border-radius', 'border-width', 'width', 'elevation'],
  },
  bevel: {
    title: 'A sharp rim',
    subject: 'box',
    target: [0.56, 0.25],
    focus:
      'Compare the narrow highlight with the full band. Move elevation through zero to put the highlight inside the groove.',
    defaults: relief,
    controls: ['elevation', 'width', 'bevel', 'edge'],
  },
  sun: {
    title: 'Turning the sun',
    subject: 'box',
    target: [0.23, 0.29],
    focus:
      'Follow the top-left shoulder. Rotate the light by 180° to swap sides. Raise amp to see grain on the bright rim.',
    defaults: { ...relief, 'sun-angle': '315deg', sun: '1.6', 'sun-color': '#fff4db', amp: '1' },
    controls: ['sun-angle', 'sun', 'sun-color', 'amp'],
  },
  ends: {
    title: 'Leaving the surface',
    subject: 'line',
    target: [0.105, 0.69],
    focus: 'Watch the first few pixels of the curve. Shape changes the rate of ascent while the width stays constant.',
    defaults: { ...groove, 'lamp-1-r': '38px', source: 'path', end: '76px', shape: '0' },
    controls: ['end', 'shape', 'elevation', 'lamp-1-power'],
  },
  gaps: {
    title: 'One path, three strokes',
    subject: 'split',
    target: [0.34, 0.62],
    focus: 'Look either side of the first gap. Switch between two ends and six. The lamp still measures one journey.',
    defaults: { ...groove, end: '46px', 'end-scope': 'stroke', shape: '0.5' },
    controls: ['end-scope', 'end', 'shape', 'lamp-1-len'],
  },
  offset: {
    title: 'Inside the groove',
    subject: 'line',
    target: [0.5, 0.5],
    focus: 'Move the filament across the centre line. The narrow emitting line moves independently of the two walls.',
    defaults: { ...groove, width: '18px', 'lamp-1-w': '1.5px', 'lamp-1-offset': '0px' },
    controls: ['lamp-1-offset', 'lamp-1-w', 'width', 'lamp-1-color'],
  },
  travel: {
    title: 'Crossing the seam',
    subject: 'loop',
    target: [0.5, 0.5],
    focus:
      'The closed figure eight starts at the crossing. A point becomes an arc as length increases. Watch it wrap across 100%.',
    defaults: { ...groove, 'lamp-1-at': '92%', 'lamp-1-len': '19%', 'lamp-1-w': '2px' },
    controls: ['lamp-1-at', 'lamp-1-len', 'lamp-1-w', 'lamp-1-power'],
  },
  sides: {
    title: 'Two sides of a filament',
    subject: 'line',
    target: [0.5, 0.5],
    focus:
      'Swap the two flows. Softness blends their boundary. Try a large radius and compare the falloff above and below the line.',
    defaults: { ...lamp, ...relief, 'lamp-1-in': '100%', 'lamp-1-out': '12%', 'lamp-1-soft': '24%' },
    controls: ['lamp-1-in', 'lamp-1-out', 'lamp-1-soft', 'lamp-1-r'],
  },
  duet: {
    title: 'Two lamps, one track',
    subject: 'line',
    target: [0.5, 0.5],
    focus:
      'Overlap the amber and cyan arcs. Their offsets start at opposite walls. Turn either lamp all the way down to see the other alone.',
    defaults: {
      ...groove,
      ...cyan,
      lift: '5px',
      'lamp-1-len': '57%',
      'lamp-2-offset': '0px',
      'lamp-2-w': '2px',
      'lamp-2-r': '60px',
      'lamp-2-in': '100%',
      'lamp-2-out': '4%',
      'lamp-2-soft': '24%',
    },
    controls: [
      'lamp-1-power',
      'lamp-1-len',
      'lamp-2-power',
      'lamp-2-color',
      'lamp-2-at',
      'lamp-2-len',
      'lamp-2-offset',
      'lamp-2-w',
      'lamp-2-r',
      'lamp-2-in',
      'lamp-2-out',
      'lamp-2-soft',
    ],
  },
  reflection: {
    title: 'Light beyond the thread',
    subject: 'line',
    target: [0.5, 0.5],
    focus:
      'Sweep lift from 0 to 24px, then vary spec. Look just beside the thread. Set direct to zero to isolate the reflected glow.',
    defaults: {
      ...relief,
      ...lamp,
      'lamp-1-power': '0.85',
      'lamp-1-at': '32%',
      'lamp-1-len': '36%',
      sun: '0',
      direct: '1',
      bounce: '1.5',
      blur: '1',
      spec: '0.8',
      lift: '10px',
    },
    controls: ['direct', 'bounce', 'blur', 'spec', 'lift'],
  },
  merge: {
    title: 'Shared tension',
    subject: 'pair',
    target: [0.5, 0.5],
    focus:
      'Move the two supports together. Inspect the saddle between them, then change sag and compare how quickly the surface settles.',
    defaults: {
      ...relief,
      bevel: '0px',
      edge: '0%',
      elevation: '8',
      sag: '12',
      gap: '42px',
      sun: '2',
      'sun-angle': '270deg',
    },
    controls: ['gap', 'sag', 'elevation', 'width'],
  },
} satisfies Record<string, Scene>
export type Example = keyof typeof scenes
export const globalKeys = new Set([
  'sun',
  'sun-angle',
  'sun-color',
  'direct',
  'bounce',
  'blur',
  'spec',
  'lift',
  'amp',
  'sag',
])
export const choices: Record<string, string[]> = {
  enabled: ['on', 'off'],
  'end-scope': ['path', 'stroke'],
  'text-method': ['skeleton', 'surface'],
}
export const limits: Record<string, number[]> = {
  elevation: [-10, 10, 0.5],
  width: [1, 28, 0.5],
  bevel: [0, 9, 0.25],
  edge: [0, 160, 1],
  shape: [-3, 3, 0.25],
  end: [0, 180, 1],
  'sun-angle': [0, 360, 1],
  sun: [0, 3, 0.05],
  amp: [0, 64, 0.5],
  direct: [0, 2, 0.05],
  bounce: [0, 5, 0.05],
  blur: [0, 1.25, 0.05],
  spec: [0, 4, 0.1],
  lift: [0, 24, 0.5],
  power: [0, 4, 0.05],
  offset: [-14, 14, 0.5],
  w: [0.25, 9, 0.25],
  r: [3, 140, 1],
  soft: [1, 100, 1],
  gap: [0, 110, 1],
  sag: [1, 35, 1],
  'border-width': [1, 20, 1],
  'border-radius': [0, 70, 1],
}
