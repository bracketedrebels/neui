export const installations = new WeakMap()

export function benchmarkAccess(doc) {
  const installation = installations.get(doc)
  if (!installation) throw Error('Mount Landscape before starting a benchmark')
  return installation.diagnostics
}
