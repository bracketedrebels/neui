import type { Draft7Schema } from '@neui-tools/json-schema'

/**
 * Переводит путь значения в путь по ключевым словам схемы.
 * @param p - Сегменты пути значения от корня.
 * @param model - Схема для выбора ключей свойств и элементов массива.
 */
export const value2model = (p: Path, { properties, items }: Model) =>
  p.flatMap<Path[number]>(segment => {
    if (typeof segment === 'string')
      return segment in (properties ?? {}) ? ['properties', segment] : ['additionalProperties']
    if (!Array.isArray(items)) return ['items']
    return segment < items.length ? ['items', segment] : ['additionalItems']
  })

/**
 * Находит схему родительского узла.
 * @param p - Путь значения от корня.
 * @param model - Исходная схема.
 * @returns Схема родителя или null для пути из одного сегмента.
 */
export const parent = (p: Path, model: Model) => {
  if (p.length === 1) return null
  const modelPath = value2model(p.slice(0, -1), model)
  return modelPath.reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], model) as Model
}

type Path = Array<string | number>
type Model = Exclude<Draft7Schema, boolean>
