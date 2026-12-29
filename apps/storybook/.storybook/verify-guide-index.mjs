import { readFileSync, writeFileSync } from 'node:fs'
import { discoverGuides, validateGuideIndex } from './guide-graph.mjs'

import { renderSitemap, markdownPath } from './guide-seo.mjs'

const site = JSON.parse(readFileSync(new URL('./site.json', import.meta.url), 'utf8'))
const guides = discoverGuides(process.cwd())
validateGuideIndex(guides, JSON.parse(readFileSync('storybook-static/index.json', 'utf8')))
console.log('Verified ' + guides.length + ' Storybook guide routes.')
writeFileSync('storybook-static/sitemap.xml', renderSitemap(site)(guides))
console.log('Generated sitemap for ' + guides.length + ' canonical guides.')

const output = 'storybook-static/'
readFileSync(output + 'llms.txt', 'utf8')
for (const guide of guides) readFileSync(output + markdownPath(guide), 'utf8')
console.log('Verified ' + guides.length + ' agent Markdown guides and llms.txt.')
