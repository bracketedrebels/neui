import { paint } from './frame.js'
import { icons, presets } from 'registry'

registerPaint(
  'neui-icon',
  class {
    static get inputProperties() {
      return ['--icon-from', '--icon-to', '--icon-preset', '--icon-progress']
    }
    paint(ctx, size, props) {
      const [a, b, name, value] = this.constructor.inputProperties.map((key) => String(props.get(key) ?? '').trim())
      paint(ctx, size.width, size.height, icons, presets, a, b || a, name, Number(value))
    }
  },
)
