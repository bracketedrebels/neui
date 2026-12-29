import type { Guide } from './guide-graph.mjs'

/** Derive a guide's search metadata from the deployment configuration and its manifest. */
export const guideMetadata: (site: Site) => (guide: Guide) => {
  title: string
  description: string
  canonical: string
}

/** Generate an XML sitemap containing only canonical documentation URLs. */
export const renderSitemap: (site: Site) => (guides: Guide[]) => string

/** Return the static file path of a guide's Markdown representation. */
export const markdownPath: (guide: Guide) => string

/** Return the public URL of a guide's Markdown representation. */
export const markdownUrl: (site: Site) => (guide: Guide) => string

type Site = { url: string; name: string }
