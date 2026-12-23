import { expect, test } from 'vitest'
import { iconify } from '../index.js'

const data = {
  prefix: 'demo',
  width: 32,
  height: 16,
  icons: { arrow: { body: '<path d="M1 1L12 4"/>' } },
  aliases: { back: { parent: 'arrow', hFlip: true } },
}
test('uses collection dimensions, expands aliases and supports explicit selection', () => {
  const all = iconify(data)
  expect(Object.keys(all)).toEqual(['demo-arrow', 'demo-back'])
  expect(all['demo-arrow'].svg).toContain('viewBox="0 0 32 16"')
  expect(all['demo-back'].svg).toContain('transform=')
  expect(iconify(data, { prefix: 'local', names: ['back'] })).toEqual({ 'local-back': all['demo-back'] })
  expect(() => iconify(data, { names: ['missing'] })).toThrow('missing')
})
