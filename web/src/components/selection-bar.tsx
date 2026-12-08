import { ExternalLink, X } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import type { Selection } from '@/hooks/use-selection'
import { OPEN_MAX, openTabs } from '@/lib/logic'

/** Shown while rows are selected: the count, the list's actions, and Clear. */
export function SelectionBar({ sel, children }: { sel: Selection; children: ReactNode }) {
  if (sel.count === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm" role="toolbar" aria-label="Selected rows">
      <span className="font-medium">{sel.count} selected</span>
      {children}
      <Button size="sm" variant="ghost" className="ml-auto" onClick={sel.clear}><X aria-hidden="true" />Clear</Button>
    </div>
  )
}

type Result = { text: string; warn: boolean } | null

/**
 * Opens the selected rows in new tabs, OPEN_MAX per press, with a short gap. Rows that did not open
 * (blocked by the browser, cancelled, over the limit) stay selected; the rest are unselected.
 */
export function OpenSelected({ sel, url }: { sel: Selection; url: (id: string) => string | null }) {
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [result, setResult] = useState<Result>(null)
  const stop = useRef(false)
  const items = [...sel.selected].map((id) => ({ id, url: url(id) })).filter((x): x is { id: string; url: string } => x.url !== null)
  if (sel.count === 0 && !result) return null

  async function run() {
    const batch = items.slice(0, OPEN_MAX)
    const rest = items.slice(OPEN_MAX).map((x) => x.id)
    stop.current = false
    setResult(null)
    setProgress({ done: 0, total: batch.length })
    const r = await openTabs(batch.map((x) => x.url), {
      // `noopener` in the features makes open() return null, so a blocked tab could not be told apart.
      open: (u) => {
        const w = window.open(u, '_blank')
        if (w) w.opener = null
        return w
      },
      sleep: (ms) => new Promise((res) => window.setTimeout(res, ms)),
      cancelled: () => stop.current,
      onProgress: (done, total) => setProgress({ done, total }),
    })
    setProgress(null)
    const left = new Set(r.left)
    sel.keep([...batch.filter((x) => left.has(x.url)).map((x) => x.id), ...rest])
    const parts = [`Opened ${r.opened} tab${r.opened === 1 ? '' : 's'}.`]
    if (r.blocked) parts.push(`The browser blocked ${r.blocked}: allow pop-ups for this site (the icon at the end of the address bar), then press Open selected again for the rows still selected.`)
    if (r.cancelled) parts.push('Stopped; the rows not opened stay selected.')
    if (rest.length) parts.push(`${rest.length} more stay selected (${OPEN_MAX} per press).`)
    setResult({ text: parts.join(' '), warn: r.blocked > 0 })
  }

  return (
    <>
      {progress ? (
        <>
          <span className="text-muted-foreground" role="status" aria-live="polite">Opening {progress.done} of {progress.total}…</span>
          <Button size="sm" variant="outline" onClick={() => { stop.current = true }}>Stop</Button>
        </>
      ) : sel.count > 0 && (
        <Button size="sm" variant="outline" disabled={items.length === 0} onClick={() => void run()}>
          <ExternalLink aria-hidden="true" />Open selected{items.length > OPEN_MAX ? ` (first ${OPEN_MAX})` : ''}
        </Button>
      )}
      {result && !progress && <span className={result.warn ? 'basis-full text-amber-700 dark:text-amber-400' : 'basis-full text-muted-foreground'} role="status" aria-live="polite">{result.text}</span>}
    </>
  )
}
