import { CheckCircle2, AlertTriangle, Send } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Busy } from '@/components/busy'
import { PanelStatus } from '@/components/panel-status'
import { RowCheckbox } from '@/components/selection-bar'
import { SourceLink } from '@/components/source-link'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { Dashboard } from '@/hooks/use-dashboard'
import { useSelection } from '@/hooks/use-selection'
import { api } from '@/lib/api'
import { panelBlocked, panelSource, projectLink, queueText } from '@/lib/logic'
import { PANEL_CARD, PANEL_HEADER } from '@/lib/panel-layout'
import { tmCount, tmNote, tmSelectable, tmShown } from '@/lib/tm'
import type { ProjectType, TmData, TmRow } from '@/lib/types'

const n = (v: number) => v.toLocaleString('en')
const STORE = (k: string) => `gte-dashboard:tm:${k}`
const id = (r: TmRow) => `${r.type}:${r.slug}`

function loadPicked(k: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(STORE(k)) ?? '[]') as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

/**
 * TM proposals: a GTE picks Top 500 plugins and themes for the locale's TM in polyglots-data and
 * sends the list to the maintainer. Uses the stored Top 500 lists only; the % is an estimate.
 */
export function TmView({ d }: { d: Dashboard }) {
  const k = d.ui.locale!
  const [tm, setTm] = useState<TmData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const pluginsAt = d.extras?.top.plugins.fetchedAt ?? null
  const themesAt = d.extras?.top.themes.fetchedAt ?? null

  useEffect(() => {
    let live = true
    api.tm(k).then((r) => {
      if (!live) return
      if (r.body) { setTm(r.body); setLoadError(null) } else setLoadError('This locale has no TM in polyglots-data yet, or the list cannot be read now.')
    }).catch(() => { if (live) setLoadError('The list cannot be read now. Try again later.') })
    return () => { live = false }
  }, [k, pluginsAt, themesAt])

  const plugins = useMemo(() => tm?.plugins.rows ?? [], [tm])
  const themes = useMemo(() => tm?.themes.rows ?? [], [tm])
  const shownPlugins = tmShown(plugins, all)
  const shownThemes = tmShown(themes, all)
  const ids = [...shownPlugins, ...shownThemes].filter(tmSelectable).map(id)
  const sel = useSelection(ids, k)

  // The selection is kept in this browser per locale, so a GTE can come back to it.
  const [restored, setRestored] = useState<string | null>(null)
  useEffect(() => {
    if (!tm || restored === k) return
    sel.keep(loadPicked(k))
    setRestored(k)
  }, [tm, k, restored, sel])
  const picked = [...sel.selected].sort().join('\n')
  useEffect(() => {
    if (restored !== k) return
    try { localStorage.setItem(STORE(k), JSON.stringify(picked ? picked.split('\n') : [])) } catch { /* not kept */ }
  }, [picked, k, restored])

  const count = tmCount(plugins, themes, sel.selected)
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-muted-foreground">
        Pick plugins and themes that your team translated and reviewed, for the {tm?.wpLocale ?? k} translation memory
        in <a className="link" target="_blank" rel="noreferrer" href="https://github.com/emreerkan/polyglots-data">polyglots-data</a>.
        The percent is for the whole plugin or theme, so it is an estimate. The maintainer checks each exact path (at least 90 % approved) before adding it.
      </p>
      {loadError && <Alert><AlertTriangle aria-hidden="true" /><AlertDescription>{loadError}</AlertDescription></Alert>}
      {tm?.tmError && <Alert variant="destructive"><AlertTriangle aria-hidden="true" /><AlertDescription>{tm.tmError}</AlertDescription></Alert>}
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={all} onCheckedChange={(v) => setAll(v === true)} />
        Show the plugins and themes already in the TM
      </label>
      <div className="grid gap-4 xl:grid-cols-2">
        <TmCard d={d} type="plugins" rows={shownPlugins} sel={sel} />
        <TmCard d={d} type="themes" rows={shownThemes} sel={sel} />
      </div>
      <SendForm k={k} wpLocale={tm?.wpLocale ?? null} count={count} disabled={!tm || Boolean(tm.tmError)} selected={sel.selected} onSent={sel.clear} />
    </div>
  )
}

function TmCard({ d, type, rows, sel }: { d: Dashboard; type: ProjectType; rows: TmRow[]; sel: ReturnType<typeof useSelection> }) {
  const p = d.extras?.top[type] ?? null
  const k = d.ui.locale!
  const mine = rows.filter(tmSelectable).map(id)
  return (
    <Card className={PANEL_CARD}>
      <CardHeader className={PANEL_HEADER}>
        <CardTitle><SourceLink href={panelSource(k, { kind: 'top', type })}>Top 500 {type}</SourceLink></CardTitle>
        <CardDescription>{type === 'plugins' ? 'A plugin adds its dev and dev-readme projects.' : 'A theme adds its one project.'}</CardDescription>
        <CardAction><PanelStatus panel={p} now={d.now()} paused={Boolean(d.pausedUntil)} readOnly={d.readOnly} minAgeMs={d.extras?.minAgeMs} onRefresh={() => d.refreshPanel(`stats:${type}`)} /></CardAction>
      </CardHeader>
      <CardContent>
        <Busy on={panelBlocked(p)} label={queueText(d.extras?.queue) ?? undefined}>
          {!p?.data && rows.length === 0 ? <p className="text-sm text-muted-foreground">No data yet. Press Load to fetch the top 500.</p>
            : rows.length === 0 ? <p className="text-sm text-muted-foreground">Every {type === 'plugins' ? 'plugin' : 'theme'} of the top 500 is already in the TM.</p> : (
            <div className="max-h-[32rem] overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10"><Checkbox aria-label={`Select every ${type === 'plugins' ? 'plugin' : 'theme'}`} checked={sel.header(mine)} disabled={mine.length === 0} onCheckedChange={(v) => sel.setAll(v === true, mine)} /></TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead className="text-right">Installs</TableHead>
                    <TableHead className="text-right">%</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => {
                    const ok = tmSelectable(r)
                    return (
                      <TableRow key={r.slug} data-state={sel.selected.has(id(r)) ? 'selected' : undefined} className={ok ? undefined : 'text-muted-foreground'}>
                        <TableCell className="w-10"><RowCheckbox sel={sel} id={id(r)} label={`Select ${r.name}`} disabled={!ok} /></TableCell>
                        <TableCell className="whitespace-normal">
                          <a target="_blank" rel="noreferrer" dir="auto" className="link" href={projectLink(k, r)}>{r.name}</a>
                          <div className="text-xs text-muted-foreground">{tmNote(r)}{ok && r.percent < 90 ? ' · under 90 %' : ''}</div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{n(r.installs)}+</TableCell>
                        <TableCell className="text-right tabular-nums" title="Estimate: the whole plugin or theme">~{r.percent}%</TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </Busy>
      </CardContent>
    </Card>
  )
}

function SendForm({ k, wpLocale, count, disabled, selected, onSent }: { k: string; wpLocale: string | null; count: { plugins: number; themes: number; paths: number }; disabled: boolean; selected: ReadonlySet<string>; onSent: () => void }) {
  const [reviewed, setReviewed] = useState('')
  const [wporg, setWporg] = useState('')
  const [slack, setSlack] = useState('')
  const [github, setGithub] = useState('')
  const [website, setWebsite] = useState('')
  const [consent, setConsent] = useState(false)
  const [state, setState] = useState<{ sending: boolean; error: string | null; sent: number | null }>({ sending: false, error: null, sent: null })
  const placeholder = `Translated and reviewed by the ${wpLocale ?? k} team.`

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const slugs = (type: string) => [...selected].filter((x) => x.startsWith(`${type}:`)).map((x) => x.slice(type.length + 1))
    setState({ sending: true, error: null, sent: null })
    const r = await api.sendTm({ locale: k, plugins: slugs('plugins'), themes: slugs('themes'), reviewed: reviewed.trim() || placeholder, wporg, slack, github, consent, website })
    if (r.ok) {
      setState({ sending: false, error: null, sent: count.paths })
      onSent()
    } else setState({ sending: false, error: r.error, sent: null })
  }

  const field = 'grid gap-1.5 text-sm'
  return (
    <Card>
      <CardHeader>
        <CardTitle>Send to the maintainer</CardTitle>
        <CardDescription>
          Selected: {count.plugins} {count.plugins === 1 ? 'plugin' : 'plugins'}, {count.themes} {count.themes === 1 ? 'theme' : 'themes'} → {count.paths} {count.paths === 1 ? 'project' : 'projects'}.
          The maintainer contacts you on WordPress Slack to confirm that you are a GTE or PTE of this locale.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4" onSubmit={(e) => void submit(e)}>
          <label className={field}>
            Who reviewed the translations (one sentence)
            <Input value={reviewed} onChange={(e) => setReviewed(e.target.value)} placeholder={placeholder} maxLength={300} />
          </label>
          <div className="grid gap-4 md:grid-cols-3">
            <label className={field}>WordPress.org username<Input required value={wporg} onChange={(e) => setWporg(e.target.value)} autoComplete="username" maxLength={60} /></label>
            <label className={field}>WordPress Slack username<Input required value={slack} onChange={(e) => setSlack(e.target.value)} maxLength={60} /></label>
            <label className={field}>GitHub username (optional)<Input value={github} onChange={(e) => setGithub(e.target.value)} maxLength={39} /></label>
          </div>
          {/* Honeypot: people never see it; a bot that fills every field fills it. */}
          <label aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
            Website<input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox className="mt-0.5" checked={consent} onCheckedChange={(v) => setConsent(v === true)} />
            I agree that these usernames are stored and sent to the maintainer of polyglots-data, to contact me about this list.
          </label>
          {state.error && <Alert variant="destructive"><AlertTriangle aria-hidden="true" /><AlertDescription>{state.error}</AlertDescription></Alert>}
          {state.sent !== null && <Alert><CheckCircle2 aria-hidden="true" /><AlertDescription>Sent: {state.sent} {state.sent === 1 ? 'project' : 'projects'}. The maintainer will contact you on WordPress Slack.</AlertDescription></Alert>}
          <div>
            <Button type="submit" disabled={disabled || state.sending || count.paths === 0 || !consent}>
              <Send aria-hidden="true" />{state.sending ? 'Sending…' : 'Send to the maintainer'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
