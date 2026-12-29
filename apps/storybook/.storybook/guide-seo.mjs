/**
 * Derive a guide's search metadata from the deployment configuration and its manifest.
 * @param {{ url: string, name: string }} site
 */
export const guideMetadata = site => guide => {
  const url = new URL(site.url)
  url.search = '?path=/docs/' + encodeURIComponent(guide.id)
  url.hash = ''
  return {
    title: [guide.title, guide.headline, site.name].join(' · '),
    description: guide.description,
    canonical: url.href,
  }
}

/**
 * Generate an XML sitemap containing only canonical documentation URLs.
 * @param {{ url: string, name: string }} site
 */
export const renderSitemap = site => guides => {
  const metadata = guideMetadata(site)
  return '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + guides.map(guide => '  <url><loc>' + escapeXml(metadata(guide).canonical) + '</loc></url>\n').join('')
    + '</urlset>\n'
}

/** Return the static file path of a guide's Markdown representation. */
export const markdownPath = guide => 'docs/' + guide.folder + '.md'

/** Return the public URL of a guide's Markdown representation. */
export const markdownUrl = site => guide => new URL(markdownPath(guide).split('/').map(encodeURIComponent).join('/'), site.url).href

const escapeXml = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&apos;')
