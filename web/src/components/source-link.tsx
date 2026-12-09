import { ExternalLink } from 'lucide-react'

/** A panel title that links to the page its data comes from. Without a page, the plain title. */
export function SourceLink({ href, children }: { href: string | null; children: React.ReactNode }) {
  if (!href) return <>{children}</>
  const host = new URL(href).host
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:underline" title={`Open the source page on ${host}`}>
      {children}
      <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden="true" />
    </a>
  )
}
