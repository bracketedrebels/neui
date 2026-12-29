export const attachments = ['attachment', 'lamp-1-attachment', 'lamp-2-attachment'].flatMap(key => [
  key, key + '-block', key + '-inline',
])

export const defaults = {
  elevation: '3',
  'sun-angle': '315deg',
  width: '',
  end: '0px',
  'end-scope': 'path',
  shape: '0',
  sag: '10',
  edge: '85%',
  bevel: '1.5px',
  direct: '1',
  bounce: '1.5',
  spec: '.8',
  lift: '3',
  blur: '1',
  amp: '1',
  'sun-color': '#ffffff',
  'lamp-1-r': '55px',
  'lamp-1-offset': '0px',
  'lamp-1-soft': '24%',
  'lamp-1-in': '100%',
  'lamp-1-out': '25%',
  'lamp-2-r': '55px',
  'lamp-2-offset': '0px',
  'lamp-2-soft': '24%',
  'lamp-2-in': '25%',
  'lamp-2-out': '100%',
  'lamp-2-power': '0',
  'lamp-2-at': '50%',
  'lamp-2-len': '18%',
  'lamp-2-color': '#65e7da',
  'lamp-2-w': '1px',
  sun: '1.35',
  'lamp-1-power': '0',
  'lamp-1-color': '#fac584',
  'lamp-1-at': '0%',
  'lamp-1-len': '18%',
  'lamp-1-w': '1px',
  'text-method': 'surface',
  source: 'auto',
  enabled: 'on',
}
export function policy(raw) {
  const fixed = {},
    scales = {}
  for (const [key, input] of Object.entries(raw)) {
    if (!Object.hasOwn(defaults, key) || ['source', 'enabled'].includes(key)) throw Error('Unsupported option ' + key)
    const values = [
      ...new Set(
        [input]
          .flat()
          .flatMap((v) => String(v).split(','))
          .map((x) => x.trim()),
      ),
    ]
    for (const v of values) {
      const type =
        key === 'lift'
          ? /^-?[\d.]+(?:px)?$/
          : key === 'sun-angle'
            ? /^-?[\d.]+deg$/
            : key === 'end-scope'
              ? /^(path|stroke)$/
              : key === 'text-method'
                ? /^(surface|skeleton)$/
                : key.endsWith('color')
                  ? /^#[0-9a-f]{6}$/i
                  : key.endsWith('-offset')
                    ? /^-?[\d.]+px$/
                    : ['width', 'bevel', 'end'].includes(key) || /-(w|r)$/.test(key)
                      ? /^[\d.]+px$/
                      : key === 'edge' || /-(at|len|in|out|soft)$/.test(key)
                        ? /^[\d.]+%$/
                        : /^-?[\d.]+$/
      if (
        !type.test(v) ||
        (key !== 'end-scope' &&
          key !== 'text-method' &&
          !key.endsWith('color') &&
          !Number.isFinite(Number(v.replace(/(px|deg|%)$/, ''))))
      )
        throw Error('Invalid ' + key + ' ' + v)
    }
    if (values.length === 1) fixed[key] = values[0]
    else scales[key] = values
  }
  return { fixed, scales }
}
export const token = (v) =>
  v === 'path' || v === 'stroke'
    ? v
    : 'v' + String(v).replace('-', 'm').replace('.', 'p').replace('%', 'pct').replace('#', 'c')
