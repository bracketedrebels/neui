import { getIconData, iconToSVG } from '@iconify/utils'

export function iconify(collection, { prefix = collection.prefix, names } = {}) {
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(prefix)) throw Error('Invalid collection prefix: ' + prefix)
  const keys = names ?? [...Object.keys(collection.icons), ...Object.keys(collection.aliases ?? {})]
  return Object.fromEntries(
    keys.map((name) => {
      if (!Object.hasOwn(collection.icons, name) && !Object.hasOwn(collection.aliases ?? {}, name))
        throw Error('Unknown icon: ' + name)
      const data = getIconData(collection, name)
      if (!data) throw Error('Invalid icon or alias: ' + name)
      const { attributes, body } = iconToSVG(data)
      return [prefix + '-' + name, { svg: '<svg viewBox="' + attributes.viewBox + '">' + body + '</svg>' }]
    }),
  )
}
