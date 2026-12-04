import { PanelStatus } from '@/components/panel-status'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { Dashboard } from '@/hooks/use-dashboard'
import { projectLink } from '@/lib/logic'
import type { Order, ProjectType } from '@/lib/types'

const n = (v: number) => v.toLocaleString('en')

export function QueueView({ d, type }: { d: Dashboard; type: ProjectType }) {
  const order = d.ui.order
  const p = d.extras?.waiting[type][order] ?? null
  const name = type === 'plugins' ? 'Plugins' : 'Themes'
  return (
    <Card>
      <CardHeader>
        <CardTitle>{name} with waiting or fuzzy strings</CardTitle>
        <CardDescription>The first page of the locale's {type} list on translate.wordpress.org.</CardDescription>
        <CardAction><PanelStatus panel={p} now={d.now()} paused={Boolean(d.pausedUntil)} readOnly={d.readOnly} minAgeMs={d.extras?.minAgeMs} onRefresh={() => d.refreshPanel(`waiting:${type}:${order}`)} /></CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        <ToggleGroup type="single" variant="outline" size="sm" value={order} onValueChange={(v) => v && d.update({ order: v as Order })} aria-label="Order">
          <ToggleGroupItem value="most">Most first</ToggleGroupItem>
          <ToggleGroupItem value="oldest">Oldest first</ToggleGroupItem>
        </ToggleGroup>
        {!p || p.data === null ? <p className="text-sm text-muted-foreground">No data yet. Press Load to fetch this list.</p>
          : p.data.length === 0 ? <p className="text-sm text-muted-foreground">Nothing waiting.</p>
          : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{type === 'plugins' ? 'Plugin' : 'Theme'}</TableHead>
                    <TableHead className="text-right">Waiting / fuzzy</TableHead>
                    <TableHead className="text-right">Remaining</TableHead>
                    <TableHead className="text-right">Progress</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {p.data.map((c) => (
                    <TableRow key={c.slug}>
                      <TableCell className="whitespace-normal"><a target="_blank" rel="noreferrer" className="link" href={projectLink(d.ui.locale!, c)}>{c.name}</a></TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{n(c.waitingFuzzy)}</TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">{n(c.remaining)}</TableCell>
                      <TableCell className="text-right tabular-nums">{c.percent}%</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
      </CardContent>
    </Card>
  )
}
