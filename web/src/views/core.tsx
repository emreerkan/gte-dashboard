import { AlertTriangle, ArrowDown, ArrowUp, Check, Clock, Eye, EyeOff, ListChecks, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CopyNames, RowCheckbox } from '@/components/selection-bar'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Progress } from '@/components/ui/progress'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { Dashboard } from '@/hooks/use-dashboard'
import { useOpenSelected } from '@/hooks/use-open-selected'
import { useSelection, type Selection } from '@/hooks/use-selection'
import { derive } from '@/lib/derive'
import { durationText, filterRows, formatAge, formatEta, rowLimitState, sortRows, unknownNote, type SortKey, type Tab, panelSource } from '@/lib/logic'
import { SourceLink } from '@/components/source-link'
import { focusRows } from '@/lib/search'
import type { Row } from '@/lib/types'
import { cn } from '@/lib/utils'

/** Older servers do not send their core lock. */
const MIN_AGE_MS = 120_000
const COLS: { key: SortKey; label: string; num?: boolean }[] = [
  { key: 'label', label: 'Project' },
  { key: 'percent', label: '%', num: true },
  { key: 'waiting', label: 'Waiting', num: true },
  { key: 'untranslated', label: 'Untranslated', num: true },
  { key: 'fuzzy', label: 'Fuzzy', num: true },
  { key: 'left', label: 'Left', num: true },
  { key: 'age', label: 'Age', num: true },
]

function Count({ value, href }: { value: number | null; href: string | undefined }) {
  if (value === null) return <span className="text-muted-foreground" />
  if (value === 0 || !href) return <span className="text-muted-foreground">0</span>
  return <a target="_blank" rel="noreferrer" className="font-medium link" href={href}>{value.toLocaleString('en')}</a>
}

/** Strings without an approved translation; a link when some of them are in no other column. */
function Left({ r }: { r: Row }) {
  if (r.left === null || r.left === undefined) return null
  if (r.left === 0) return <span className="text-muted-foreground">0</span>
  const text = r.left.toLocaleString('en')
  const href = r.links?.changesRequested
  return href
    ? <a target="_blank" rel="noreferrer" className="font-medium link" href={href} title="Some of these strings have changes requested, which no other column counts. Open them.">{text}</a>
    : <span title="Strings without an approved translation">{text}</span>
}

export function CoreView({ d }: { d: Dashboard }) {
  const { ui, status } = d
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'work', dir: 'desc' })
  const [editing, setEditing] = useState(false)
  // Re-render every second while this IP waits, so the countdown runs and the buttons open on time.
  const waitUntil = status?.rowLimit?.nextAt ?? null
  const [, tick] = useState(0)
  useEffect(() => {
    if (waitUntil === null) return
    const id = window.setInterval(() => {
      tick((n) => n + 1)
      if (d.now() >= waitUntil) window.clearInterval(id)
    }, 1000)
    return () => window.clearInterval(id)
    // d.now() only adds the server clock offset; a new dashboard object each render must not restart the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitUntil])
  const x = status ? derive(status, null, ui.branches, ui.order, d.hidden) : null
  // While editing the list, hidden projects stay in the table (dimmed) so they can be shown again.
  // A search jump adds the row when this view leaves it out, with the reason.
  const focusPath = editing ? null : d.focus?.path ?? null
  const focused = x && status ? focusRows(filterRows(editing ? x.shown : x.rows, ui.tab), status.rows, focusPath, { hidden: d.hidden, branchPaths: new Set(x.shown.map((r) => r.path)) }) : null
  const rows = focused ? sortRows(focused.rows, sort.key, sort.dir) : []
  const [flash, setFlash] = useState<string | null>(null)
  const hasStatus = Boolean(status)
  useEffect(() => {
    if (!focusPath || !hasStatus) return
    const el = document.querySelector(`[data-path="${CSS.escape(focusPath)}"]`)
    if (!el) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' })
    setFlash(focusPath)
    const id = window.setTimeout(() => setFlash(null), 2500)
    return () => window.clearTimeout(id)
    // Each jump (d.focus.n) runs it once, also for the same row.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.focus?.n, hasStatus])
  // Rows without a translation set have no page to open.
  const sel = useSelection(editing ? [] : rows.filter((r) => r.links).map((r) => r.path), ui.locale)
  const open = useOpenSelected(sel, (path) => rows.find((r) => r.path === path)?.links?.set ?? null)
  if (!status || !x) return <Card><CardContent className="py-8 text-muted-foreground">Loading…</CardContent></Card>
  const hiddenSet = new Set(d.hidden)
  const unknown = unknownNote(x.rows)
  const now = d.now()
  const paused = Boolean(d.pausedUntil)
  const limit = rowLimitState(status.rowLimit, now)
  const rowMinAge = status.rowMinAgeMs ?? status.minAgeMs ?? MIN_AGE_MS
  const onSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'label' ? 'asc' : 'desc' }))

  return (
    <Card>
      <CardHeader>
        <CardTitle><SourceLink href={ui.locale ? panelSource(ui.locale, { kind: 'core' }) : null}>Projects</SourceLink></CardTitle>
        <CardDescription>WordPress core (development and release branches), meta and app projects. From the translate.wordpress.org API{d.readOnly ? '; read-only for now, so this is the last saved data.' : '; refresh with Refresh core data in the sidebar, or the button on a row for a project older than 15 minutes (5 row refreshes per person, then a short wait).'}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!d.readOnly && limit.text && <p className={limit.locked ? 'text-sm text-amber-700 dark:text-amber-400' : 'text-sm text-muted-foreground'} role="status" aria-live="polite">{limit.text}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs value={ui.tab} onValueChange={(v) => d.update({ tab: v as Tab })}>
            <TabsList>
              <TabsTrigger value="work">Needs work ({x.tabs.work})</TabsTrigger>
              <TabsTrigger value="review">Review ({x.tabs.review})</TabsTrigger>
              <TabsTrigger value="translate">Translate ({x.tabs.translate})</TabsTrigger>
              <TabsTrigger value="all">All ({x.tabs.all})</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {!editing && open.button}
            {!editing && <CopyNames sel={sel} name={(path) => path} />}
            <Button size="sm" variant={editing ? 'default' : 'outline'} aria-pressed={editing} onClick={() => setEditing((v) => !v)}>
              {editing ? <Check aria-hidden="true" /> : <ListChecks aria-hidden="true" />}
              {editing ? 'Done' : 'Edit my list'}
            </Button>
            <span className="ml-2">Branches</span>
            <ToggleGroup type="single" variant="outline" size="sm" value={ui.branches} onValueChange={(v) => v && d.update({ branches: v as 'latest' | 'all' })}>
              <ToggleGroupItem value="latest">Latest 3</ToggleGroupItem>
              <ToggleGroupItem value="all">All</ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>
        {editing ? (
          <p className="text-sm text-muted-foreground">Hide the projects you do not work on. They leave the table and the counts. Your list is kept in this browser only, per locale.</p>
        ) : x.hidden > 0 && (
          <p className="text-sm text-muted-foreground">
            {x.hidden} project{x.hidden === 1 ? '' : 's'} hidden by your list.{' '}
            <button type="button" className="link" onClick={() => setEditing(true)}>Edit my list</button>
          </p>
        )}
        {unknown && ui.tab !== 'all' && <p className="text-sm text-amber-700 dark:text-amber-400">{unknown}</p>}
        {open.note}
        {status.progress && !paused && (
          <div className="grid gap-1.5 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm" role="status" aria-live="polite">
            <p className="flex items-center gap-2">
              <RefreshCw className="size-4 animate-spin text-primary" aria-hidden="true" />
              <span><span className="font-medium">Refreshing core data:</span> {status.progress.done} of {status.progress.total} · {formatEta(status.progress.etaMs)}</span>
            </p>
            <Progress value={(100 * status.progress.done) / Math.max(1, status.progress.total)} aria-label="Core data refresh" />
            <p className="text-muted-foreground">Lighter rows wait for their update. Their numbers can be old, but their links open the live pages.</p>
          </div>
        )}
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                {editing
                  ? <TableHead className="w-10"><span className="sr-only">Show</span></TableHead>
                  : <TableHead className="w-10"><Checkbox aria-label="Select every project in this view" checked={sel.header()} onCheckedChange={(v) => sel.setAll(v === true)} /></TableHead>}
                {COLS.map((c) => (
                  <TableHead key={c.key} className={c.num ? 'text-right' : ''} aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                    <button type="button" className="inline-flex items-center gap-1 font-medium" onClick={() => onSort(c.key)}>
                      {c.label}
                      {sort.key === c.key && (sort.dir === 'asc' ? <ArrowUp className="size-3" aria-hidden="true" /> : <ArrowDown className="size-3" aria-hidden="true" />)}
                    </button>
                  </TableHead>
                ))}
                <TableHead><span className="sr-only">Refresh</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <CoreRow key={r.path} r={r} mark={r.path === focusPath ? focused?.mark ?? null : null} flash={r.path === flash} now={now} paused={paused} readOnly={d.readOnly} minAgeMs={rowMinAge} limited={limit.locked ? limit.text : null} onRefresh={() => d.refreshProject(r.path)}
                  edit={editing ? { hidden: hiddenSet.has(r.path), toggle: () => d.toggleProject(r.path) } : null} sel={editing ? null : sel} />
              ))}
            </TableBody>
          </Table>
        </div>
        {rows.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {ui.tab === 'all' ? 'No projects.' : unknown ? 'Nothing to do among the projects with data.' : 'Nothing to do in this view.'}
          </p>
        )}
      </CardContent>
    </Card>
  )
}

function CoreRow({ r, mark, flash, now, paused, readOnly, minAgeMs, limited, onRefresh, edit, sel }: { r: Row; mark: string | null; flash: boolean; now: number; paused: boolean; readOnly: boolean; minAgeMs: number; limited: string | null; onRefresh: () => void; edit: { hidden: boolean; toggle: () => void } | null; sel: Selection | null }) {
  const recent = r.fetchedAt !== null && now - r.fetchedAt <= minAgeMs
  const picked = sel?.selected.has(r.path) ?? false
  return (
    <TableRow data-path={r.path} className={cn('transition-colors duration-700', flash && 'bg-primary/15', edit?.hidden ? 'opacity-50' : r.refresh === 'queued' ? 'opacity-60' : undefined)} data-state={picked ? 'selected' : undefined}>
      {sel && (
        <TableCell className="w-10">
          <RowCheckbox sel={sel} id={r.path} label={`Select ${r.label}`} disabled={!r.links} />
        </TableCell>
      )}
      {edit && (
        <TableCell className="w-10">
          <Button size="icon-sm" variant="ghost" aria-pressed={!edit.hidden} aria-label={`${edit.hidden ? 'Show' : 'Hide'} ${r.label}`} title={edit.hidden ? 'Hidden: show it again' : 'Shown: hide it'} onClick={edit.toggle}>
            {edit.hidden ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </Button>
        </TableCell>
      )}
      <TableCell className="whitespace-normal">
        {r.links ? <a target="_blank" rel="noreferrer" className="link" href={r.links.set}>{r.label}</a> : r.label}
        {mark && <span className="ml-2 text-xs text-muted-foreground">({mark})</span>}
      </TableCell>
      {r.state === 'ok' ? (
        <>
          <TableCell className="text-right tabular-nums">{r.percent}%</TableCell>
          <TableCell className="text-right tabular-nums"><Count value={r.waiting} href={r.links?.waiting} /></TableCell>
          <TableCell className="text-right tabular-nums"><Count value={r.untranslated} href={r.links?.untranslated} /></TableCell>
          <TableCell className="text-right tabular-nums"><Count value={r.fuzzy} href={r.links?.fuzzy} /></TableCell>
          <TableCell className="text-right tabular-nums"><Left r={r} /></TableCell>
        </>
      ) : (
        <TableCell colSpan={5} className="text-right text-muted-foreground">
          {r.state === 'no-set' ? 'no set' : r.state === 'loading' ? 'loading…' : `error: ${r.error}`}
        </TableCell>
      )}
      <TableCell className="text-right tabular-nums">
        {r.refresh === 'current' ? (
          <span className="inline-flex items-center gap-1 text-primary">
            <RefreshCw className="size-3.5 animate-spin" aria-hidden="true" /> updating
          </span>
        ) : r.refresh === 'queued' ? (
          <span className="inline-flex items-center gap-1 text-muted-foreground" title={r.fetchedAt !== null ? `Data is ${formatAge(now - r.fetchedAt)} old; waiting in the refresh queue` : 'Waiting in the refresh queue'}>
            <Clock className="size-3.5" aria-hidden="true" /> queued
          </span>
        ) : r.fetchedAt !== null && (
          <span className={r.stale ? 'inline-flex items-center gap-1 text-amber-700 dark:text-amber-400' : ''} title={r.stale ? `Last refresh failed: ${r.error}` : undefined}>
            {r.stale && <AlertTriangle className="size-3.5" aria-hidden="true" />}
            {formatAge(now - r.fetchedAt)}
          </span>
        )}
      </TableCell>
      <TableCell className="w-10">
        {!readOnly && <Button size="icon-sm" variant="ghost" aria-label={`Refresh ${r.label}`} title={limited ?? (recent ? `Refreshed less than ${durationText(minAgeMs)} ago; next refresh at ${new Date(r.fetchedAt! + minAgeMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Refresh this project now')} disabled={paused || recent || limited !== null || r.refresh === 'current'} onClick={onRefresh}>
          <RefreshCw aria-hidden="true" />
        </Button>}
      </TableCell>
    </TableRow>
  )
}
