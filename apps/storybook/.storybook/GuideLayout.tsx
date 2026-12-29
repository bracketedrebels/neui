import { DocsContainer } from '@storybook/addon-docs/blocks'
import type { ComponentProps } from 'react'
import { memo, useEffect, useRef, useState } from 'react'
import type { Guide } from './guide-graph.mjs'
import { guideMetadata, markdownUrl } from './guide-seo.mjs'
import site from './site.json'

/** Renders the documentation graph as a desktop tree or two touch navigation rows. */
export function GuideLayout(props: ComponentProps<typeof DocsContainer>) {
  const article = useRef<HTMLElement>(null)
  const mobile = useRef<HTMLElement>(null)
  const [sections, setSections] = useState<Section[]>([])
  const [activeSection, setActiveSection] = useState('')
  const params = new URLSearchParams(location.search)
  const currentId = params.get('id') ?? params.get('path')?.split('/').pop()
  const current = guides.find(guide => guide.id === currentId)
  const root = current && rootOf(current)
  const parent = current && parentOf(current)

  useEffect(() => {
    if (!current) return
    const node = article.current
    if (!node) return
    const clearMetadata = applyMetadata(current)
    let frame = 0
    const updateActive = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const headings = Array.from(node.querySelectorAll<HTMLHeadingElement>('h2[id]'))
        const top = document.querySelector('.guide-bar')?.getBoundingClientRect().bottom ?? 0
        setActiveSection(headings.filter(heading => heading.getBoundingClientRect().top <= top + 32).at(-1)?.id ?? '')
      })
    }
    const update = () => {
      const next = Array.from(node.querySelectorAll<HTMLHeadingElement>('h2[id]'), heading => ({
        id: heading.id, label: heading.innerText.trim(),
      }))
      setSections(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next)
      updateActive()
    }
    update()
    const observer = new MutationObserver(update)
    observer.observe(node, { childList: true, subtree: true })
    window.addEventListener('scroll', updateActive, { passive: true })
    window.addEventListener('resize', updateActive)
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', updateActive)
      window.removeEventListener('resize', updateActive)
      cancelAnimationFrame(frame)
      clearMetadata()
    }
  }, [current])

  useEffect(() => {
    const row = mobile.current?.querySelector<HTMLElement>('.guide-mobile-packages')
    const selected = row?.querySelector<HTMLElement>('[aria-current]')
    if (row && selected) {
      const bounds = row.getBoundingClientRect()
      const item = selected.getBoundingClientRect()
      if (item.left < bounds.left || item.right > bounds.right)
        row.scrollLeft += item.left - bounds.left - (bounds.width - item.width) / 2
    }
  }, [current])

  const sectionLinks = sections.map(section => <a key={section.id} href={'#' + section.id}
    aria-current={activeSection === section.id ? 'location' : undefined}>{section.label}</a>)

  return <div className="neui-guides">
    <header className="guide-bar">
      <a href="./" target="_top">NeUI Tools</a>
      <a href="https://github.com/bracketedrebels/neui" aria-label="NEUI on GitHub">GitHub ↗</a>
    </header>
    <div className="guide-layout">
      <aside className="guide-sidebar">
        <h2>Packages</h2>
        <nav className="guide-packages" aria-label="Package guides">
          {roots.map(guide => <GuideBranch key={guide.key} guide={guide} current={current} />)}
        </nav>
        {sections.length > 0 && <>
          <h2>On this page</h2>
          <nav className="guide-sections" aria-label="On this page">{sectionLinks}</nav>
        </>}
      </aside>
      <main className="guide-article" ref={article}><StableDocsContainer {...props} />
        {current && childrenOf(current).length > 0 && <section className="guide-related" aria-label="Extensions">
          <h2>Extensions</h2>
          {childrenOf(current).map(guide => <GuideLink key={guide.key} guide={guide} />)}
        </section>}
      </main>
    </div>
    <aside className="guide-mobile" ref={mobile} aria-label="Documentation navigation">
      <nav className="guide-mobile-details" aria-label="On this page">
        {parent && <GuideLink guide={parent} label={'← ' + parent.title} />}
        {parent && current && <GuideLink guide={current} current />}
        {sectionLinks}
        {current && childrenOf(current).length > 0 && <>
          <span className="guide-nav-separator" aria-hidden="true">·</span>
          {childrenOf(current).map(guide => <GuideLink key={guide.key} guide={guide} />)}
        </>}
      </nav>
      <nav className="guide-mobile-packages" aria-label="Package guides">
        {roots.map(guide => <GuideLink key={guide.key} guide={guide}
          current={guide === current} ancestor={guide === root && guide !== current} />)}
      </nav>
    </aside>
  </div>
}

// Storybook scrolls to the URL hash after every DocsContainer render.
// A scrollspy update must not re-render the document or repeat that jump.
const StableDocsContainer = memo(DocsContainer)

type Section = { id: string; label: string }
declare const __NEUI_GUIDES__: Guide[]

const guides = __NEUI_GUIDES__
const roots = guides.filter(guide => !guide.extends)
const parentOf = (guide: Guide) => guides.find(candidate => candidate.key === guide.extends)
const childrenOf = (guide: Guide) => guides.filter(candidate => candidate.extends === guide.key)

function applyMetadata(guide: Guide) {
  const { title, description, canonical } = guideMetadata(site)(guide)
  const previousTitle = document.title
  document.title = title
  const meta = document.createElement('meta')
  meta.name = 'description'
  meta.content = description
  const link = document.createElement('link')
  link.rel = 'canonical'
  link.href = canonical
  const markdown = document.createElement('link')
  markdown.rel = 'alternate'
  markdown.type = 'text/markdown'
  markdown.href = markdownUrl(site)(guide)
  document.head.append(meta, link, markdown)
  return () => {
    meta.remove()
    link.remove()
    markdown.remove()
    if (document.title === title) document.title = previousTitle
  }
}

function rootOf(guide: Guide): Guide {
  const parent = parentOf(guide)
  return parent ? rootOf(parent) : guide
}

function GuideBranch({ guide, current }: { guide: Guide; current?: Guide }) {
  const children = childrenOf(guide)
  return <div className="guide-branch">
    <GuideLink guide={guide} current={guide === current} ancestor={current !== undefined && guide !== current && rootOf(current) === guide} />
    {children.length > 0 && <div className="guide-extensions">
      <div className="guide-extension-label">Extensions</div>
      {children.map(child => <GuideBranch key={child.key} guide={child} current={current} />)}
    </div>}
  </div>
}

function GuideLink({ guide, current, ancestor, label }: { guide: Guide; current?: boolean; ancestor?: boolean; label?: string }) {
  return <a href={'./?path=/docs/' + guide.id} target="_top"
    aria-current={current ? 'page' : ancestor ? 'location' : undefined}
    className={guide.extends && !label ? 'guide-extension-link' : undefined}>
    {guide.extends && !label && <span className="guide-extension-icon" aria-hidden="true">◇</span>}
    {label ?? guide.title}
  </a>
}
