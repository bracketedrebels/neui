import type { Guide } from './guide-graph.mjs'

/** Derive a guide's search metadata from the deployment configuration and its manifest. */
export const guideMetadata: (site: Site) => (guide: Guide) => {
  title: string
  description: string
  canonical: string
}

/** Generate an XML sitemap containing only canonical documentation URLs. */
export const renderSitemap: (site: Site) => (guides: Guide[]) => string

type Site = { url: string; name: string }
