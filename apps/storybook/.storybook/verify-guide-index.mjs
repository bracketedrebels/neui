import { readFileSync } from 'node:fs'
import { discoverGuides, validateGuideIndex } from './guide-graph.mjs'

const guides = discoverGuides(process.cwd())
validateGuideIndex(guides, JSON.parse(readFileSync('storybook-static/index.json', 'utf8')))
console.log('Verified ' + guides.length + ' Storybook guide routes.')
