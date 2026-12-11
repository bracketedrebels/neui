import { DocsContainer } from '@storybook/addon-docs/blocks'
import type { ComponentProps } from 'react'
import { useEffect, useRef, useState } from 'react'

type Entry = { id: string; type: string; title: string; name: string }

async function loadGuides(): Promise<Entry[]> {
  const response = await fetch('./index.json')
  if (!response.ok) throw Error('Could not load package guides')
  const index: { entries: Record<string, Entry> } = await response.json()
  return Object.values(index.entries)
    .filter(entry => entry.type === 'docs' && entry.title.startsWith('Utilities/') && entry.name === 'Docs')
    .sort((a, b) => a.title.localeCompare(b.title))
}

export function GuideLayout(props: ComponentProps<typeof DocsContainer>) {
  const [guides, setGuides] = useState<Entry[]>([])
  const article = useRef<HTMLElement>(null)
  const [sections, setSections] = useState<{ id: string; label: string }[]>([])
  const [failed, setFailed] = useState(false)
  const params = new URLSearchParams(location.search)
  const currentId = params.get('id') ?? params.get('path')?.split('/').pop()
  useEffect(() => {
    let mounted = true
    loadGuides().then(entries => { if (mounted) setGuides(entries) }, () => { if (mounted) setFailed(true) })
    return () => { mounted = false }
  }, [])
  const current = guides.find(entry => entry.id === currentId)
  useEffect(() => {
    if (!current) return
    document.title = current.title.slice('Utilities/'.length) + ' · NEUI'
    const headings = article.current?.querySelectorAll<HTMLHeadingElement>('h2[id]')
    setSections(Array.from(headings ?? [], node => ({ id: node.id, label: node.innerText.trim() })))
  }, [current])

  return <div className="neui-guides">
    <header className="guide-bar">
      <a href="./" target="_top">NeUI Tools</a>
      <a href="https://github.com/bracketedrebels/neui" aria-label="NEUI on GitHub">GitHub ↗</a>
    </header>
    <div className="guide-layout">
      <aside className="guide-sidebar">
        <h2>Packages</h2>
        <nav className="guide-packages" aria-label="Package guides">
          {failed && <span>Package navigation unavailable.</span>}
          {guides.map(entry => <a key={entry.id} href={'./?path=/docs/' + entry.id} target="_top"
            aria-current={currentId === entry.id ? 'page' : undefined}>{entry.title.slice('Utilities/'.length)}</a>)}
        </nav>
        {sections.length > 0 && <>
          <h2>On this page</h2>
          <nav className="guide-sections" aria-label="On this page">
            {sections.map(section => <a key={section.id} href={'#' + section.id}>{section.label}</a>)}
          </nav>
        </>}
      </aside>
      <main className="guide-article" ref={article}><DocsContainer {...props} /></main>
    </div>
  </div>
}
