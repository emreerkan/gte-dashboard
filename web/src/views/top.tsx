import { TrendingDown, TrendingUp } from 'lucide-react'
import { Busy } from '@/components/busy'
import { PanelStatus } from '@/components/panel-status'
import { CopyNames, RowCheckbox } from '@/components/selection-bar'
import { Checkbox } from '@/components/ui/checkbox'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { Dashboard } from '@/hooks/use-dashboard'
import { useOpenSelected } from '@/hooks/use-open-selected'
import { useSelection } from '@/hooks/use-selection'
import { panelBlocked, projectLink, projectPath, queueText, panelSource } from '@/lib/logic'
import { SourceLink } from '@/components/source-link'
import type { ProjectType, StatRow } from '@/lib/types'

const n = (v: number) => v.toLocaleString('en')

export function TopView({ d }: { d: Dashboard }) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        A language pack is built when the Stable strings of a plugin or theme reach 90 %. The percent here is for the whole project, so it can differ a little.
      </p>
      <div className="grid gap-4 xl:grid-cols-2">
        <TopCard d={d} type="plugins" />
        <TopCard d={d} type="themes" />
      </div>
    </div>
  )
}

function TopCard({ d, type }: { d: Dashboard; type: ProjectType }) {
  const p = d.extras?.top[type] ?? null
  const t = p?.data ?? null
  return (
    <Card>
      <CardHeader>
        <CardTitle><SourceLink href={panelSource(d.ui.locale!, { kind: 'top', type })}>Top 500 {type}</SourceLink></CardTitle>
        <CardDescription>By active installations.</CardDescription>
        <CardAction><PanelStatus panel={p} now={d.now()} paused={Boolean(d.pausedUntil)} readOnly={d.readOnly} minAgeMs={d.extras?.minAgeMs} onRefresh={() => d.refreshPanel(`stats:${type}`)} /></CardAction>
      </CardHeader>
      <CardContent>
        <Busy on={panelBlocked(p)} label={queueText(d.extras?.queue) ?? undefined} className="space-y-5">
        {!t ? <p className="text-sm text-muted-foreground">No data yet. Press Load to fetch the top 500.</p> : (
          <>
            <div className="grid grid-cols-3 gap-3">
              <Stat label="At 90 % or more" value={`${t.at90}`} sub={`of ${t.total}`} />
              <Stat label="At 100 %" value={`${t.at100}`} sub={`of ${t.total}`} />
              <Stat
                label="Change, 7 days"
                value={t.change ? `${t.change.at90 >= 0 ? '+' : ''}${t.change.at90}` : '–'}
                sub={t.change ? `since ${t.change.since}` : 'needs 7 days of data'}
                icon={t.change ? (t.change.at90 >= 0 ? <TrendingUp className="size-4 text-emerald-600" aria-hidden="true" /> : <TrendingDown className="size-4 text-red-600" aria-hidden="true" />) : null}
              />
            </div>
            {t.near.length === 0 && t.waiting.length === 0 && t.next && t.next.length > 0 ? (
              <>
                <RowTable title="Next to work on" rows={t.next} k={d.ui.locale!} cols={['%', 'Untranslated']} cells={(r) => [`${r.percent}%`, n(r.untranslated)]}
                  note="No project is close to 90 %, and nothing waits for review. Order: below 90 %, fewest strings to 90 % first; then fewest strings to 100 %." />
              </>
            ) : (
              <>
                <RowTable title="Close to 90 % (fewest strings to go first)" rows={t.near} k={d.ui.locale!} cols={['%', 'Untranslated']} cells={(r) => [`${r.percent}%`, n(r.untranslated)]} />
                <RowTable title="Waiting for review" rows={t.waiting} k={d.ui.locale!} cols={['Waiting', '%']} cells={(r) => [n(r.waiting), `${r.percent}%`]} />
              </>
            )}
          </>
        )}
        </Busy>
      </CardContent>
    </Card>
  )
}

function Stat({ label, value, sub, icon }: { label: string; value: string; sub: string; icon?: React.ReactNode }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="flex items-center gap-1.5 text-2xl font-semibold tabular-nums">{value}{icon}</p>
      <p className="text-xs text-muted-foreground">{sub}</p>
    </div>
  )
}

function RowTable({ title, rows, k, cols, cells, note }: { title: string; rows: StatRow[]; k: string; cols: [string, string]; cells: (r: StatRow) => [string, string]; note?: string }) {
  const shown = rows.slice(0, 10)
  const sel = useSelection(shown.map((r) => r.slug), k)
  const link = (slug: string) => {
    const r = shown.find((x) => x.slug === slug)
    return r ? projectLink(k, r) : null
  }
  const open = useOpenSelected(sel, link)
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{title}</h3>
        {rows.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {open.button}
            <CopyNames sel={sel} name={(slug) => { const r = shown.find((x) => x.slug === slug); return r ? projectPath(r) : null }} />
          </div>
        )}
      </div>
      {open.note}
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">None.</p> : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow><TableHead className="w-10"><Checkbox aria-label={`Select every row of ${title}`} checked={sel.header()} onCheckedChange={(v) => sel.setAll(v === true)} /></TableHead><TableHead>Name</TableHead><TableHead className="text-right">{cols[0]}</TableHead><TableHead className="text-right">{cols[1]}</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((r) => {
                const [a, b] = cells(r)
                return (
                  <TableRow key={r.slug} data-state={sel.selected.has(r.slug) ? 'selected' : undefined}>
                    <TableCell className="w-10"><RowCheckbox sel={sel} id={r.slug} label={`Select ${r.name}`} /></TableCell>
                    <TableCell className="whitespace-normal"><a target="_blank" rel="noreferrer" className="link" href={projectLink(k, r)}>{r.name}</a></TableCell>
                    <TableCell className="text-right tabular-nums">{a}</TableCell>
                    <TableCell className="text-right tabular-nums">{b}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
    </div>
  )
}
