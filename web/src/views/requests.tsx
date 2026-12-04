import { MessageSquare } from 'lucide-react'
import { PanelStatus } from '@/components/panel-status'
import { Badge } from '@/components/ui/badge'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { Dashboard } from '@/hooks/use-dashboard'
import { formatAge, otherLocales } from '@/lib/logic'
import type { Request } from '@/lib/types'

const n = (v: number) => v.toLocaleString('en')

export function RequestsView({ d }: { d: Dashboard }) {
  const p = d.extras?.requests ?? null
  const wpLocale = d.status?.locale.wpLocale ?? null
  return (
    <Card>
      <CardHeader>
        <CardTitle>Open requests</CardTitle>
        <CardDescription>
          Unresolved posts for <code>{wpLocale ?? d.ui.locale}</code> on the Polyglots site (PTE requests and review requests), with the status of the plugin or theme they name.
        </CardDescription>
        <CardAction><PanelStatus panel={p} now={d.now()} paused={Boolean(d.pausedUntil)} readOnly={d.readOnly} minAgeMs={d.extras?.minAgeMs} onRefresh={() => d.refreshPanel('requests')} /></CardAction>
      </CardHeader>
      <CardContent>
        {!d.extras ? <p className="text-sm text-muted-foreground">Loading…</p>
          : p === null ? <p className="text-sm text-muted-foreground">This locale has no WordPress locale code, so it has no request tag.</p>
          : p.data === null ? <p className="text-sm text-muted-foreground">No data yet. Press Load to fetch the open requests.</p>
          : p.data.length === 0 ? <p className="text-sm text-muted-foreground">No open requests.</p>
          : <ul className="divide-y">{p.data.map((r) => <RequestItem key={r.link} r={r} wpLocale={wpLocale} now={d.now()} />)}</ul>}
      </CardContent>
    </Card>
  )
}

function RequestItem({ r, wpLocale, now }: { r: Request; wpLocale: string | null; now: number }) {
  const others = otherLocales(r.locales, wpLocale)
  // Stable shows the language pack state; other parts only when they have strings to review.
  const counts = r.counts.filter((c, i) => i === 0 || c.waiting || c.fuzzy)
  return (
    <li className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <a target="_blank" rel="noreferrer" className="font-medium link" href={r.link}>{r.title}</a>
        {r.comments === 0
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
            const attention = c.waiting > 0 || c.fuzzy > 0
            return (
              <Badge key={c.label} asChild variant={attention ? 'default' : 'outline'}>
                <a target="_blank" rel="noreferrer" href={c.link}>{parts.join(' · ')}</a>
              </Badge>
            )
          })}
        </div>
      )}
    </li>
  )
}
