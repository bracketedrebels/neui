import type { IconifyJSON } from '@iconify/types'

/** Expand a local collection including aliases. A literal prefix and names retain the exact generated keys. */
export function iconify<
  const Set extends IconifyJSON,
  const Prefix extends string = Set['prefix'],
  const Name extends string = string,
>(collection: Set, options?: { prefix?: Prefix; names?: readonly Name[] }): Record<`${Prefix}-${Name}`, { svg: string }>
