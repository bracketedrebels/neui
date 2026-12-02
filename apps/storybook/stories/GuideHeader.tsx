import { useEffect } from 'react'

export function GuideHeader({ title }: { title: string }) {
  useEffect(() => { document.title = `${title} · NEUI` }, [title])

  return <header className="neui-guide-header sb-unstyled">
    <h1>{title}</h1>
    <a href="https://github.com/bracketedrebels/neui" aria-label="NEUI on GitHub">
      GitHub
    </a>
  </header>
}
