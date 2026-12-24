import { ExternalLink, FileText, Globe, Link as LinkIcon, MessageSquare, Package, SearchIcon, Table2 } from 'lucide-react'
import { useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import type { Dashboard } from '@/hooks/use-dashboard'
import { buildIndex, matchRanges, queryWords, searchHits, type Hit, type SearchGroup } from '@/lib/search'

/*
 * Search (⌘K, Ctrl+K or /): projects, requests, plugins and themes, pages, links and locales, from the data
 * the page already holds. Every word must match; case and marks do not count ("portugues" finds "Português").
 * Enter: a project opens its row in the Projects view; ⌘/Ctrl+Enter opens it on translate.wordpress.org.
 */
const ICON: Record<SearchGroup, typeof Table2> = { Projects: Table2, Requests: MessageSquare, 'Plugins & themes': Package, Pages: FileText, Links: LinkIcon, Locales: Globe }
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

function Marked({ text, words }: { text: string; words: string[] }) {
  const ranges = matchRanges(text, words)
  if (!ranges.length) return <>{text}</>
  const out: React.ReactNode[] = []
  let at = 0
  for (const [s, e] of ranges) {
    if (s > at) out.push(text.slice(at, s))
    out.push(<mark key={s} className="rounded-sm bg-yellow-200 px-px text-foreground dark:bg-yellow-500/40">{text.slice(s, e)}</mark>)
    at = e
  }
  if (at < text.length) out.push(text.slice(at))
  return <>{out}</>
}

export function Search({ d }: { d: Dashboard }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [active, setActive] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))
      if ((e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) || (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  const { status, extras, ui } = d
  const index = useMemo(() => {
    const cards = extras ? (['plugins', 'themes'] as const).flatMap((t) => [...(extras.waiting[t].most.data ?? []), ...(extras.waiting[t].oldest.data ?? [])]) : []
    const top = extras ? (['plugins', 'themes'] as const).flatMap((t) => { const s = extras.top[t].data; return s ? [...s.near, ...s.waiting, ...(s.next ?? [])] : [] }) : []
    return buildIndex({
      locale: ui.locale, wpLocale: status?.locale.wpLocale ?? null, rows: status?.rows ?? [], hidden: d.hidden,
      requests: extras?.requests?.data ?? null, cards, top, locales: d.locales, tmEnabled: d.tmEnabled,
    })
  }, [status, extras, ui.locale, d.hidden, d.locales, d.tmEnabled])
  const words = useMemo(() => queryWords(q), [q])
  const groups = useMemo(() => searchHits(index, q), [index, q])

  const close = () => { setOpen(false); setQ('') }
  const openUrl = (href: string) => window.open(href, '_blank', 'noopener,noreferrer')
  const run = (h: Hit) => {
    close()
    const a = h.action
    if (a.kind === 'project') d.focusProject(a.path)
    else if (a.kind === 'view') d.update({ view: a.view })
    else if (a.kind === 'locale') d.update({ locale: a.key, view: ui.view })
    else if (h.href) openUrl(h.href)
  }
  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey)) return
    const h = groups.flatMap((g) => g.hits).find((x) => x.key === active)
    if (!h?.href) return
    e.preventDefault()
    close()
    openUrl(h.href)
  }

  return (
    <>
      <Button variant="outline" size="sm" className="h-8 shrink-0 gap-2 text-muted-foreground" onClick={() => setOpen(true)} aria-label="Search" aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}>
        <SearchIcon className="size-4" aria-hidden="true" />
        <span className="hidden sm:inline">Search</span>
        <kbd className="hidden rounded border bg-muted px-1 font-mono text-[10px] sm:inline">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())} title="Search" description="Search projects, requests, plugins and themes, pages, links and locales" className="sm:max-w-xl">
        <Command shouldFilter={false} value={active} onValueChange={setActive} onKeyDown={onKeyDown}>
          <CommandInput placeholder="Search projects, requests, plugins, locales…" value={q} onValueChange={setQ} />
          <CommandList className="max-h-[60vh]">
            <CommandEmpty>No results.</CommandEmpty>
            {groups.map((g) => {
              const Icon = ICON[g.group]
              return (
                <CommandGroup key={g.group} heading={g.total > g.hits.length ? `${g.group} · ${g.hits.length} of ${g.total}` : g.group}>
                  {g.hits.map((h) => (
                    <CommandItem key={h.key} value={h.key} onSelect={() => run(h)} className="flex items-start gap-2">
                      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium"><Marked text={h.title} words={words} /></div>
                        {h.sub && <div className="truncate text-xs text-muted-foreground"><Marked text={h.sub} words={words} /></div>}
                      </div>
                      {h.action.kind === 'url' && <ExternalLink className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )
            })}
          </CommandList>
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t px-3 py-2 text-xs text-muted-foreground">
            <span><kbd className="font-mono">↵</kbd> open</span>
            <span><kbd className="font-mono">{isMac ? '⌘↵' : 'Ctrl ↵'}</kbd> open on wordpress.org</span>
            <span><kbd className="font-mono">esc</kbd> close</span>
          </div>
        </Command>
      </CommandDialog>
    </>
  )
}
