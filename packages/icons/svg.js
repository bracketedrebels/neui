export function svg(source) {
  if (typeof source !== 'string' || !source.trim()) throw Error('Expected inline SVG or a file path')
  return source.trimStart().startsWith('<') ? { svg: source } : { file: source }
}
