import type { IconifyJSON } from '@iconify/types'
import { iconify } from '../index.js'

declare const data: IconifyJSON
const result = iconify(data, { prefix: 'nav', names: ['play', 'pause'] })
result['nav-play'].svg satisfies string
// @ts-expect-error An explicit selection only exposes selected icons.
result['nav-stop']
