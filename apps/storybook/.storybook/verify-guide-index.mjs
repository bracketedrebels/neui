import { readFileSync, writeFileSync } from 'node:fs'
import { discoverGuides, validateGuideIndex } from './guide-graph.mjs'

import { renderSitemap } from './guide-seo.mjs'

const site = JSON.parse(readFileSync(new URL('./site.json', import.meta.url), 'utf8'))
const guides = discoverGuides(process.cwd())
validateGuideIndex(guides, JSON.parse(readFileSync('storybook-static/index.json', 'utf8')))
console.log('Verified ' + guides.length + ' Storybook guide routes.')
writeFileSync('storybook-static/sitemap.xml', renderSitemap(site)(guides))
console.log('Generated sitemap for ' + guides.length + ' canonical guides.')
