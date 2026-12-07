import { Check, MessageSquare, Undo2 } from 'lucide-react'
import { PanelStatus } from '@/components/panel-status'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { Dashboard } from '@/hooks/use-dashboard'
import { formatAge, otherLocales, splitRequests } from '@/lib/logic'
import type { Request } from '@/lib/types'

const n = (v: number) => v.toLocaleString('en')

export function RequestsView({ d }: { d: Dashboard }) {
  const p = d.extras?.requests ?? null
  const wpLocale = d.status?.locale.wpLocale ?? null
  const split = p?.data ? splitRequests(p.data, d.done) : null
  return (
    <Card>
      <CardHeader>
        <CardTitle>Open requests</CardTitle>
        <CardDescription>
          Unresolved posts for <code>{wpLocale ?? d.ui.locale}</code> on the Polyglots site (PTE requests and review requests), with the status of the plugin or theme they name.
          {' '}Mark a request as done when you have handled it; the mark is kept in this browser only.
        </CardDescription>
        <CardAction><PanelStatus panel={p} now={d.now()} paused={Boolean(d.pausedUntil)} readOnly={d.readOnly} minAgeMs={d.extras?.minAgeMs} onRefresh={() => d.refreshPanel('requests')} /></CardAction>
      </CardHeader>
      <CardContent>
        {!d.extras ? <p className="text-sm text-muted-foreground">Loading…</p>
          : p === null ? <p className="text-sm text-muted-foreground">This locale has no WordPress locale code, so it has no request tag.</p>
          : !split ? <p className="text-sm text-muted-foreground">No data yet. Press Load to fetch the open requests.</p>
          : split.waiting.length + split.done.length === 0 ? <p className="text-sm text-muted-foreground">No open requests.</p>
          : (
            <div className="flex flex-col gap-6">
              <section aria-labelledby="req-waiting">
                <h3 id="req-waiting" className="mb-2 text-sm font-medium">Waiting <span className="text-muted-foreground">({split.waiting.length})</span></h3>
                {split.waiting.length === 0
                  ? <p className="text-sm text-muted-foreground">Nothing waiting. All open requests are marked as done.</p>
                  : <ul className="divide-y">{split.waiting.map((r) => <RequestItem key={r.link} r={r} wpLocale={wpLocale} now={d.now()} onToggle={() => d.toggleRequest(r.link, r.comments)} />)}</ul>}
              </section>
              {split.done.length > 0 && (
                <section aria-labelledby="req-done">
                  <h3 id="req-done" className="mb-2 text-sm font-medium">Done <span className="text-muted-foreground">({split.done.length})</span></h3>
                  <ul className="divide-y">{split.done.map((r) => <RequestItem key={r.link} r={r} done newReplies={r.newReplies} wpLocale={wpLocale} now={d.now()} onToggle={() => d.toggleRequest(r.link, r.comments)} />)}</ul>
                </section>
              )}
            </div>
          )}
      </CardContent>
    </Card>
  )
}

function RequestItem({ r, wpLocale, now, done = false, newReplies = 0, onToggle }: { r: Request; wpLocale: string | null; now: number; done?: boolean; newReplies?: number; onToggle: () => void }) {
  const others = otherLocales(r.locales, wpLocale)
  // Stable shows the language pack state; other parts only when they have strings to review.
  const counts = r.counts.filter((c, i) => i === 0 || c.waiting || c.fuzzy)
  return (
    <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <div className={done ? 'flex min-w-0 flex-1 flex-col gap-1.5 opacity-60' : 'flex min-w-0 flex-1 flex-col gap-1.5'}>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <a target="_blank" rel="noreferrer" className="font-medium link" href={r.link}>{r.title}</a>
          {done
            ? <Badge variant="secondary"><Check aria-hidden="true" />Done</Badge>
            : r.comments === 0
              ? <Badge variant="outline" className="border-amber-500/60 text-amber-700 dark:text-amber-400">No reply</Badge>
              : <Badge variant="secondary"><MessageSquare aria-hidden="true" />{r.comments}</Badge>}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span>{r.author} · {formatAge(now - r.date)} ago</span>
          {others.length > 0 && <span title={others.join(', ')}>also for {others.length} other locale{others.length === 1 ? '' : 's'}</span>}
        </div>
        {counts.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {counts.map((c) => {
              const parts = [`${c.label} ${c.percent}%`]
              if (c.waiting) parts.push(`${n(c.waiting)} waiting`)
              if (c.fuzzy) parts.push(`${n(c.fuzzy)} fuzzy`)
              if (c.untranslated) parts.push(`${n(c.untranslated)} untranslated`)
              const attention = !done && (c.waiting > 0 || c.fuzzy > 0)
              return (
                <Badge key={c.label} asChild variant={attention ? 'default' : 'outline'}>
                  <a target="_blank" rel="noreferrer" href={c.link}>{parts.join(' · ')}</a>
                </Badge>
              )
            })}
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        {newReplies > 0 && (
          <Badge variant="outline" className="border-amber-500/60 text-amber-700 dark:text-amber-400">
            <MessageSquare aria-hidden="true" />{newReplies} new {newReplies === 1 ? 'reply' : 'replies'}
          </Badge>
        )}
        <Button size="sm" variant="outline" onClick={onToggle}>
          {done ? <><Undo2 aria-hidden="true" />Mark as waiting</> : <><Check aria-hidden="true" />Mark as done</>}
        </Button>
      </div>
    </li>
  )
}
