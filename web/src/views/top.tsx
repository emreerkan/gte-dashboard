import { TrendingDown, TrendingUp } from 'lucide-react'
import { PanelStatus } from '@/components/panel-status'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { Dashboard } from '@/hooks/use-dashboard'
import { projectLink } from '@/lib/logic'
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
        <CardTitle>Top 500 {type}</CardTitle>
        <CardDescription>By active installations.</CardDescription>
        <CardAction><PanelStatus panel={p} now={d.now()} paused={Boolean(d.pausedUntil)} readOnly={d.readOnly} minAgeMs={d.extras?.minAgeMs} onRefresh={() => d.refreshPanel(`stats:${type}`)} /></CardAction>
      </CardHeader>
      <CardContent className="space-y-5">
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
            <RowTable title="Close to 90 % (fewest strings to go first)" rows={t.near} k={d.ui.locale!} cols={['%', 'Untranslated']} cells={(r) => [`${r.percent}%`, n(r.untranslated)]} />
            <RowTable title="Waiting for review" rows={t.waiting} k={d.ui.locale!} cols={['Waiting', '%']} cells={(r) => [n(r.waiting), `${r.percent}%`]} />
          </>
        )}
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

function RowTable({ title, rows, k, cols, cells }: { title: string; rows: StatRow[]; k: string; cols: [string, string]; cells: (r: StatRow) => [string, string] }) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">{title}</h3>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">None.</p> : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Name</TableHead><TableHead className="text-right">{cols[0]}</TableHead><TableHead className="text-right">{cols[1]}</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {rows.slice(0, 10).map((r) => {
                const [a, b] = cells(r)
                return (
                  <TableRow key={r.slug}>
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
    </div>
  )
}
