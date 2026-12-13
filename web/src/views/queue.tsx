import { Busy } from '@/components/busy'
import { PanelStatus } from '@/components/panel-status'
import { CopyNames, RowCheckbox } from '@/components/selection-bar'
import { Checkbox } from '@/components/ui/checkbox'
import { PANEL_CARD, PANEL_HEADER } from '@/lib/panel-layout'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { Dashboard } from '@/hooks/use-dashboard'
import { useOpenSelected } from '@/hooks/use-open-selected'
import { useSelection } from '@/hooks/use-selection'
import { panelBlocked, projectLink, projectPath, queueScope, queueText, panelSource } from '@/lib/logic'
import { SourceLink } from '@/components/source-link'
import type { Order, ProjectType } from '@/lib/types'

const n = (v: number) => v.toLocaleString('en')

export function QueueView({ d, type }: { d: Dashboard; type: ProjectType }) {
  const order = d.ui.order
  const p = d.extras?.waiting[type][order] ?? null
  const blocked = panelBlocked(p)
  const name = type === 'plugins' ? 'Plugins' : 'Themes'
  const cards = p?.data ?? []
  const sel = useSelection(cards.map((c) => c.slug), `${d.ui.locale}:${type}:${order}`)
  const link = (slug: string) => {
    const c = cards.find((x) => x.slug === slug)
    return c ? projectLink(d.ui.locale!, c) : null
  }
  const open = useOpenSelected(sel, link)
  return (
    <Card className={PANEL_CARD}>
      <CardHeader className={PANEL_HEADER}>
        <CardTitle><SourceLink href={panelSource(d.ui.locale!, { kind: 'waiting', type, order })}>{name} with waiting or fuzzy strings</SourceLink></CardTitle>
        <CardDescription>{queueScope(p, type, order)}</CardDescription>
        <CardAction><PanelStatus panel={p} now={d.now()} paused={Boolean(d.pausedUntil)} readOnly={d.readOnly} minAgeMs={d.extras?.minAgeMs} onRefresh={() => d.refreshPanel(`waiting:${type}:${order}`)} /></CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* The order stays usable while this list loads: the other order is another list. */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div inert={blocked} className={blocked ? 'flex flex-wrap items-center gap-2 opacity-40' : 'flex flex-wrap items-center gap-2'}>
            {open.button}
            <CopyNames sel={sel} name={(slug) => projectPath({ type, slug })} />
          </div>
          <ToggleGroup type="single" variant="outline" size="sm" value={order} onValueChange={(v) => v && d.update({ order: v as Order })} aria-label="Order">
            <ToggleGroupItem value="most">Most first</ToggleGroupItem>
            <ToggleGroupItem value="oldest">Oldest first</ToggleGroupItem>
          </ToggleGroup>
        </div>
        <Busy on={blocked} label={queueText(d.extras?.queue) ?? undefined} className="space-y-4">
        {open.note}
        {!p || p.data === null ? <p className="text-sm text-muted-foreground">No data yet. Press Load to fetch this list.</p>
          : p.data.length === 0 ? <p className="text-sm text-muted-foreground">Nothing waiting.</p>
          : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10"><Checkbox aria-label={`Select every ${type === 'plugins' ? 'plugin' : 'theme'}`} checked={sel.header()} onCheckedChange={(v) => sel.setAll(v === true)} /></TableHead>
                    <TableHead>{type === 'plugins' ? 'Plugin' : 'Theme'}</TableHead>
                    <TableHead className="text-right">Waiting / fuzzy</TableHead>
                    <TableHead className="text-right">Remaining</TableHead>
                    <TableHead className="text-right">Progress</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {p.data.map((c) => (
                    <TableRow key={c.slug} data-state={sel.selected.has(c.slug) ? 'selected' : undefined}>
                      <TableCell className="w-10"><RowCheckbox sel={sel} id={c.slug} label={`Select ${c.name}`} /></TableCell>
                      <TableCell className="whitespace-normal"><a target="_blank" rel="noreferrer" dir="auto" className="link" href={projectLink(d.ui.locale!, c)}>{c.name}</a></TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{n(c.waitingFuzzy)}</TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">{n(c.remaining)}</TableCell>
                      <TableCell className="text-right tabular-nums">{c.percent}%</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </Busy>
      </CardContent>
    </Card>
  )
}
