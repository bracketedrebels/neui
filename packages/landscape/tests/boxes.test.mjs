import { expect, test } from 'vitest'
import { grooveBox } from '../src/boxes.js'
import { exclude } from '../src/intervals.js'
import { strokes } from '../src/rays.js'

test('only a single untapered gap on the top straight edge can use the box shortcut', () => {
  const segments = [[0, 0, 120, 0, 120, 0], [120, 0, 0, 80, 80, 120],
    [120, 80, -120, 0, 120, 200], [0, 80, 0, -80, 80, 320]]
  const box = [100, 50, 60, 40, 15]
  const g = { box, L: 400, z: -2, closed: true, paths: strokes(segments), segments }
  const clipped = exclude(g, [[0.05, 0.2]])
  expect(grooveBox(g)).toEqual([...box, 0, 0])
  expect(grooveBox(clipped)).toEqual([...box, 75, 135])
  expect(grooveBox({ ...clipped, end: 12 })).toBeNull()
  expect(grooveBox({ ...clipped, z: 1 })).toBeNull()
  expect(grooveBox(exclude(g, [[0.1, 0.23]]))).toBeNull()
  expect(grooveBox(exclude(g, [[0, 0.1], [0.2, 0.21]]))).toBeNull()
  expect(grooveBox(exclude(g, [[0.01, 0.05], [0.1, 0.2]]))).toBeNull()
})
