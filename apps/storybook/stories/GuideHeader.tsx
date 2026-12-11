import { useEffect } from 'react'

export function GuideHeader({ title }: { title: string }) {
  useEffect(() => { document.title = `${title} · NEUI` }, [title])

  return <header className="neui-guide-header sb-unstyled">
    <h1>{title}</h1>
    <nav aria-label="Package guides">{['Leaving', 'Landscape', 'I18N', 'CLI'].map(name =>
      <a key={name} aria-current={title === name ? 'page' : undefined}
        href={'?path=/docs/utilities-' + name.toLowerCase() + '--docs'}>{name}</a>)}</nav>
    <a href="https://github.com/bracketedrebels/neui" aria-label="NEUI on GitHub">
      GitHub
    </a>
  </header>
}
