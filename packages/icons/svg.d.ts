/** Read a Vite-root-relative file at build time or use inline SVG markup. */
export function svg(source: string): { svg: string } | { file: string }
