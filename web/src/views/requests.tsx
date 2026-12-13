import { Check, MessageSquare, Undo2 } from 'lucide-react'
import { Busy } from '@/components/busy'
import { PanelStatus } from '@/components/panel-status'
import { CopyNames, RowCheckbox } from '@/components/selection-bar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { PANEL_CARD, PANEL_HEADER, ROW_ACTIONS, ROW_BODY } from '@/lib/panel-layout'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { Dashboard } from '@/hooks/use-dashboard'
import { useOpenSelected } from '@/hooks/use-open-selected'
import { useSelection, type Selection } from '@/hooks/use-selection'
import { countLabel, formatAge, otherLocales, panelBlocked, projectPath, splitRequests, panelSource } from '@/lib/logic'
import { SourceLink } from '@/components/source-link'
import type { Request } from '@/lib/types'

const n = (v: number) => v.toLocaleString('en')

export function RequestsView({ d }: { d: Dashboard }) {
  const p = d.extras?.requests ?? null
  const wpLocale = d.status?.locale.wpLocale ?? null
  const split = p?.data ? splitRequests(p.data, d.done) : null
  const waitingIds = split?.waiting.map((r) => r.link) ?? []
  const doneIds = split?.done.map((r) => r.link) ?? []
  const sel = useSelection([...waitingIds, ...doneIds], d.ui.locale)
  const pickedWaiting = split?.waiting.filter((r) => sel.selected.has(r.link)) ?? []
  const pickedDone = split?.done.filter((r) => sel.selected.has(r.link)) ?? []
  const open = useOpenSelected(sel, (id) => id)
  const bulk = (items: Request[], done: boolean) => {
    d.setRequestsDone(items.map((r) => ({ link: r.link, comments: r.comments })), done)
    sel.clear()
  }
  return (
    <Card className={PANEL_CARD}>
      <CardHeader className={PANEL_HEADER}>
        <CardTitle><SourceLink href={panelSource(d.ui.locale!, { kind: 'requests', wpLocale })}>Open requests</SourceLink></CardTitle>
        <CardDescription>
          Unresolved posts for <code>{wpLocale ?? d.ui.locale}</code> on the Polyglots site (PTE requests and review requests), with the status of the plugin or theme they name.
          {' '}Mark a request as done when you have handled it; the mark is kept in this browser only.
          {p?.more && <>{' '}Only the newest {n(p.data?.length ?? 0)} are listed: the title links to all of them.</>}
        </CardDescription>
        <CardAction><PanelStatus panel={p} now={d.now()} paused={Boolean(d.pausedUntil)} readOnly={d.readOnly} minAgeMs={d.extras?.minAgeMs} onRefresh={() => d.refreshPanel('requests')} /></CardAction>
      </CardHeader>
      <CardContent>
        <Busy on={panelBlocked(p)} label="Loading the request list…">
        {!d.extras ? <p className="text-sm text-muted-foreground">Loading…</p>
          : p === null ? <p className="text-sm text-muted-foreground">This locale has no WordPress locale code, so it has no request tag.</p>
          : !split ? <p className="text-sm text-muted-foreground">No data yet. Press Load to fetch the open requests.</p>
          : split.waiting.length + split.done.length === 0 ? <p className="text-sm text-muted-foreground">No open requests.</p>
          : (
            <div className="flex flex-col gap-6">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Selected requests">
                  <Button size="sm" variant="outline" disabled={pickedWaiting.length === 0} onClick={() => bulk(pickedWaiting, true)}><Check aria-hidden="true" />Mark as done{countLabel(pickedWaiting.length)}</Button>
                  <Button size="sm" variant="outline" disabled={pickedDone.length === 0} onClick={() => bulk(pickedDone, false)}><Undo2 aria-hidden="true" />Mark as waiting{countLabel(pickedDone.length)}</Button>
                  {open.button}
                  <CopyNames sel={sel} name={(link) => { const p = (d.extras?.requests?.data ?? []).find((r) => r.link === link)?.projects[0]; return p ? projectPath(p) : null }} />
                </div>
                {open.note}
              </div>
              <section aria-labelledby="req-waiting">
                <SectionHead id="req-waiting" title="Waiting" ids={waitingIds} sel={sel} />
                {split.waiting.length === 0
                  ? <p className="text-sm text-muted-foreground">Nothing waiting. All open requests are marked as done.</p>
                  : <ul className="divide-y">{split.waiting.map((r) => <RequestItem key={r.link} r={r} sel={sel} wpLocale={wpLocale} now={d.now()} onToggle={() => d.toggleRequest(r.link, r.comments)} />)}</ul>}
              </section>
              {split.done.length > 0 && (
                <section aria-labelledby="req-done">
                  <SectionHead id="req-done" title="Done" ids={doneIds} sel={sel} />
                  <ul className="divide-y">{split.done.map((r) => <RequestItem key={r.link} r={r} sel={sel} done newReplies={r.newReplies} wpLocale={wpLocale} now={d.now()} onToggle={() => d.toggleRequest(r.link, r.comments)} />)}</ul>
                </section>
              )}
            </div>
          )}
        </Busy>
      </CardContent>
    </Card>
  )
}

/** A list heading with a checkbox that selects every request of the list. */
function SectionHead({ id, title, ids, sel }: { id: string; title: string; ids: string[]; sel: Selection }) {
  return (
    <div className="mb-2 flex items-center gap-3">
      {ids.length > 0 && <Checkbox aria-label={`Select every ${title.toLowerCase()} request`} checked={sel.header(ids)} onCheckedChange={(v) => sel.setAll(v === true, ids)} />}
      <h3 id={id} className="text-sm font-medium">{title} <span className="text-muted-foreground">({ids.length})</span></h3>
    </div>
  )
}

function RequestItem({ r, sel, wpLocale, now, done = false, newReplies = 0, onToggle }: { r: Request; sel: Selection; wpLocale: string | null; now: number; done?: boolean; newReplies?: number; onToggle: () => void }) {
  const others = otherLocales(r.locales, wpLocale)
  // Stable shows the language pack state; other parts only when they have strings to review.
  const counts = r.counts.filter((c, i) => i === 0 || c.waiting || c.fuzzy)
  return (
    <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <RowCheckbox sel={sel} id={r.link} label={`Select ${r.title}`} className="mt-1" />
      <div className={ROW_BODY}>
        <div className={done ? 'flex min-w-0 flex-1 flex-col gap-1.5 opacity-60' : 'flex min-w-0 flex-1 flex-col gap-1.5'}>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <a target="_blank" rel="noreferrer" dir="auto" className="font-medium link" href={r.link}>{r.title}</a>
            {done
              ? <Badge variant="secondary"><Check aria-hidden="true" />Done</Badge>
              : r.comments === 0
                ? <Badge variant="outline" className="border-amber-500/60 text-amber-700 dark:text-amber-400">No reply</Badge>
                : <Badge variant="secondary"><MessageSquare aria-hidden="true" />{r.comments}</Badge>}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span><bdi>{r.author}</bdi> · {formatAge(now - r.date)} ago</span>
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
        <div className={ROW_ACTIONS}>
          {newReplies > 0 && (
            <Badge variant="outline" className="border-amber-500/60 text-amber-700 dark:text-amber-400">
              <MessageSquare aria-hidden="true" />{newReplies} new {newReplies === 1 ? 'reply' : 'replies'}
            </Badge>
          )}
          <Button size="sm" variant="outline" onClick={onToggle}>
            {done ? <><Undo2 aria-hidden="true" />Mark as waiting</> : <><Check aria-hidden="true" />Mark as done</>}
          </Button>
        </div>
      </div>
    </li>
  )
}
