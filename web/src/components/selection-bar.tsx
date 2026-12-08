import { ExternalLink } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Selection } from '@/hooks/use-selection'
import { OPEN_MAX, openTabs } from '@/lib/logic'

/** "(n)" after an action label while rows are selected. */
export const countLabel = (n: number) => (n ? ` (${n})` : '')

/**
 * "Open selected": opens the selected rows in new tabs, OPEN_MAX per press, with a short gap.
 * Rows that did not open (blocked by the browser, stopped, over the limit) stay selected.
 * `button` is always shown (disabled with nothing selected) so the toolbar never moves; `note`
 * is the result of the last press, for a line of its own below the toolbar.
 */
export function useOpenSelected(sel: Selection, url: (id: string) => string | null) {
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [result, setResult] = useState<{ text: string; warn: boolean } | null>(null)
  const stop = useRef(false)
  const items = [...sel.selected].map((id) => ({ id, url: url(id) })).filter((x): x is { id: string; url: string } => x.url !== null)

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

  const button = progress ? (
    <Button size="sm" variant="outline" onClick={() => { stop.current = true }} aria-live="polite">
      Opening {progress.done} of {progress.total}… Stop
    </Button>
  ) : (
    <Button size="sm" variant="outline" disabled={items.length === 0} onClick={() => void run()}>
      <ExternalLink aria-hidden="true" />Open selected{items.length > OPEN_MAX ? ` (first ${OPEN_MAX} of ${items.length})` : countLabel(items.length)}
    </Button>
  )
  const note = result && !progress
    ? <p className={result.warn ? 'text-sm text-amber-700 dark:text-amber-400' : 'text-sm text-muted-foreground'} role="status" aria-live="polite">{result.text}</p>
    : null
  return { button, note }
}
