import { map } from 'rxjs'

/** One module can mask the source arc or remove distance from its timeline. */
export default function create({ name, marker }) {
  const prefix = '--' + name + '-'
  return {
    afterMeasure: map((scene) => ({
      ...scene,
      supports: scene.supports.map((s) => {
        if (!s.markers.includes(marker)) return s
        const len = percentage(s.properties[prefix + 'len'])
        if (!len) return s
        const at = percentage(s.properties[prefix + 'at'])
        const kind = s.properties[prefix + 'mode'] === 'cut' ? 'cuts' : 'masks'
        const ranges = [...s[kind], [at, Math.min(1, at + len)]]
        if (s.closed && at + len > 1) ranges.push([0, at + len - 1])
        return { ...s, [kind]: ranges }
      }),
    })),
  }
}

function percentage(value) {
  return Math.min(1, Math.max(0, parseFloat(value) / 100 || 0))
}
