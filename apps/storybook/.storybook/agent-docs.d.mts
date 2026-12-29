import type { Plugin } from 'vite'
import type { Guide } from './guide-graph.mjs'

/** Capture Storybook's parsed MDX and emit the agent documentation assets. */
export function createAgentDocs(options: { appDirectory: string; site: Site; guides: Guide[] }): {
  remarkPlugin: () => (tree: unknown, file: { value: unknown }) => void
  vitePlugin: Plugin
}

/** Generate the machine-readable index from the guide graph. */
export const renderLlms: (site: Site) => (guides: Guide[]) => string

/** Convert a parsed guide without executing MDX. */
export const renderGuideMarkdown: (options: {
  site: Site
  guides: Guide[]
  readSource: (guide: Guide) => (specifier: string, kind: 'raw' | 'install') => string
}) => (guide: Guide) => (tree: unknown) => string

type Site = { url: string; name: string; description: string; repository?: string }
