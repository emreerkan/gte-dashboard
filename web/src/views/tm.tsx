import { AlertTriangle, Check, CheckCheck, CheckCircle2, ChevronDown, ChevronRight, Copy, Send } from 'lucide-react'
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
import { Textarea } from '@/components/ui/textarea'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { Dashboard } from '@/hooks/use-dashboard'
import { useSelection } from '@/hooks/use-selection'
import { api } from '@/lib/api'
import { panelBlocked, panelSource, projectLink, queueText } from '@/lib/logic'
import { PANEL_CARD, PANEL_HEADER } from '@/lib/panel-layout'
import { customPreview, tmCount, tmFullIds, tmNote, tmPaths, tmSelectable, tmShown, tmYaml, type CustomEntry } from '@/lib/tm'
import type { ProjectType, TmData, TmRow } from '@/lib/types'

const n = (v: number) => v.toLocaleString('en')
const STORE = (k: string) => `gte-dashboard:tm:${k}`
const CUSTOM_STORE = (k: string) => `gte-dashboard:tm-custom:${k}`
type CustomText = { plugins: string; themes: string }

function loadCustom(k: string): CustomText {
  try {
    const v = JSON.parse(localStorage.getItem(CUSTOM_STORE(k)) ?? 'null') as Partial<CustomText> | null
    return { plugins: typeof v?.plugins === 'string' ? v.plugins : '', themes: typeof v?.themes === 'string' ? v.themes : '' }
  } catch {
    return { plugins: '', themes: '' }
  }
}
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

  // Other plugins and themes, typed by the GTE: kept in this browser per locale, like the selection.
  const [custom, setCustomState] = useState<{ key: string; text: CustomText }>(() => ({ key: k, text: loadCustom(k) }))
  const customText = custom.key === k ? custom.text : loadCustom(k)
  const setCustom = (text: CustomText) => {
    setCustomState({ key: k, text })
    try { localStorage.setItem(CUSTOM_STORE(k), JSON.stringify(text)) } catch { /* not kept */ }
  }
  const inTm = useMemo(() => new Set(tm?.inTm ?? []), [tm])
  const excluded = useMemo(() => new Set(tm?.excluded ?? []), [tm])
  const customPlugins = customPreview(customText.plugins, 'plugins', inTm, excluded, new Set(plugins.map((r) => r.slug)))
  const customThemes = customPreview(customText.themes, 'themes', inTm, excluded, new Set(themes.map((r) => r.slug)))

  const picked500 = tmCount(plugins, themes, sel.selected)
  // A typed slug that is also selected in a list counts once.
  const extra = (entries: CustomEntry[], type: string) => entries.filter((e) => !e.error && !sel.selected.has(`${type}:${e.slug}`))
  const extraPlugins = extra(customPlugins, 'plugins')
  const extraThemes = extra(customThemes, 'themes')
  const count = {
    plugins: picked500.plugins + extraPlugins.length,
    themes: picked500.themes + extraThemes.length,
    paths: picked500.paths + [...extraPlugins, ...extraThemes].reduce((n, e) => n + e.adds, 0),
  }
  const customErrors = [...customPlugins, ...customThemes].filter((e) => e.error).length
  // The send form's reviewed and username fields: also the `reviewed` and `by` of the YAML output.
  const [reviewed, setReviewed] = useState('')
  const [wporg, setWporg] = useState('')
  const placeholder = `Translated and reviewed by the ${tm?.wpLocale ?? k} team.`
  const yaml = tmYaml(tmPaths(plugins, themes, sel.selected, customPlugins, customThemes), {
    added: new Date(d.now()).toISOString().slice(0, 10), by: wporg.trim().replace(/^@/, ''), reviewed: reviewed.trim() || placeholder,
  })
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
      <Card>
        <CardHeader>
          <CardTitle>Other plugins and themes</CardTitle>
          <CardDescription>
            Not in the top 500? Name them here: a slug, a project path or a wordpress.org URL, one per line. These are not checked
            here; the maintainer checks that each one exists and is at least 90 % approved.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <CustomBox label="Plugins" placeholder={'contact-form-7\nhttps://wordpress.org/plugins/hello-dolly/'} value={customText.plugins} onChange={(v) => setCustom({ ...customText, plugins: v })} entries={customPlugins} />
          <CustomBox label="Themes" placeholder={'astra\nhttps://wordpress.org/themes/neve/'} value={customText.themes} onChange={(v) => setCustom({ ...customText, themes: v })} entries={customThemes} />
        </CardContent>
      </Card>
      <SendForm placeholder={placeholder} reviewed={reviewed} setReviewed={setReviewed} wporg={wporg} setWporg={setWporg} k={k} count={count} disabled={!tm || Boolean(tm.tmError)} blocked={customErrors > 0 ? `Remove or correct the ${customErrors === 1 ? 'entry' : `${customErrors} entries`} marked in red under Other plugins and themes.` : null}
        selected={sel.selected} customPlugins={customPlugins.filter((e) => !e.error).map((e) => e.input)} customThemes={customThemes.filter((e) => !e.error).map((e) => e.input)}
        onSent={() => { sel.clear(); setCustom({ plugins: '', themes: '' }) }} />
      <YamlOutput yaml={yaml} file={`locales/${tm?.wpLocale ?? k}/tm.yaml`} />
    </div>
  )
}

function TmCard({ d, type, rows, sel }: { d: Dashboard; type: ProjectType; rows: TmRow[]; sel: ReturnType<typeof useSelection> }) {
  const p = d.extras?.top[type] ?? null
  const k = d.ui.locale!
  const mine = rows.filter(tmSelectable).map(id)
  const full = tmFullIds(rows)
  const fullLeft = full.filter((x) => !sel.selected.has(x)).length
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
            <div className="grid gap-2">
            <div>
              <Button size="sm" variant="outline" disabled={fullLeft === 0} onClick={() => sel.setAll(true, full)}
                title={`Select every ${type === 'plugins' ? 'plugin' : 'theme'} at 100 % (the estimate for the whole ${type === 'plugins' ? 'plugin' : 'theme'})`}>
                <CheckCheck aria-hidden="true" />Select 100 % ({fullLeft === 0 && full.length > 0 ? 'all selected' : fullLeft})
              </Button>
            </div>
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
            </div>
          )}
        </Busy>
      </CardContent>
    </Card>
  )
}

function CustomBox({ label, placeholder, value, onChange, entries }: { label: string; placeholder: string; value: string; onChange: (v: string) => void; entries: CustomEntry[] }) {
  return (
    <label className="grid content-start gap-1.5 text-sm">
      {label}
      <Textarea rows={4} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} spellCheck={false} />
      {entries.length > 0 && (
        <ul className="grid gap-0.5 text-xs" aria-live="polite">
          {entries.map((e) => (
            <li key={e.input} className={e.error ? 'text-destructive' : 'text-muted-foreground'}>
              {e.slug && <span className="font-mono">{e.slug}</span>}{e.slug ? ': ' : ''}{e.note}
            </li>
          ))}
        </ul>
      )}
    </label>
  )
}

/**
 * The tm.yaml entries of the current list, built in the browser as polyglots-admin builds them.
 * Hidden until opened; the copy button works either way.
 */
function YamlOutput({ yaml, file }: { yaml: string; file: string }) {
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const entries = yaml ? yaml.split('\n  - ').length : 0
  useEffect(() => {
    if (state === 'idle') return
    const t = window.setTimeout(() => setState('idle'), 2000)
    return () => window.clearTimeout(t)
  }, [state])
  async function copy() {
    try {
      await navigator.clipboard.writeText(yaml)
      setState('copied')
    } catch {
      setState('failed')
    }
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <button type="button" className="flex items-center gap-1.5" aria-expanded={open} aria-controls="tm-yaml" onClick={() => setOpen(!open)}>
            {open ? <ChevronDown className="size-4" aria-hidden="true" /> : <ChevronRight className="size-4" aria-hidden="true" />}
            YAML output
          </button>
        </CardTitle>
        <CardDescription>
          The entries for <code>{file}</code>, to paste under <code>projects:</code>. They follow the list above and the form fields.
        </CardDescription>
        <CardAction>
          <Button size="sm" variant="outline" disabled={entries === 0} onClick={() => void copy()} aria-live="polite"
            title={state === 'failed' ? 'The browser did not allow access to the clipboard' : 'Copy the YAML'}>
            {state === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : 'Copy'}
          </Button>
        </CardAction>
      </CardHeader>
      {open && (
        <CardContent id="tm-yaml">
          {yaml
            ? <pre className="max-h-[32rem] overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-xs">{yaml}</pre>
            : <p className="text-sm text-muted-foreground">Pick a plugin or theme, or name one above, to build the entries.</p>}
        </CardContent>
      )}
    </Card>
  )
}

function SendForm({ placeholder, reviewed, setReviewed, wporg, setWporg, k, count, disabled, blocked, selected, customPlugins, customThemes, onSent }: { placeholder: string; reviewed: string; setReviewed: (v: string) => void; wporg: string; setWporg: (v: string) => void; k: string; count: { plugins: number; themes: number; paths: number }; disabled: boolean; blocked: string | null; selected: ReadonlySet<string>; customPlugins: string[]; customThemes: string[]; onSent: () => void }) {
  const [slack, setSlack] = useState('')
  const [github, setGithub] = useState('')
  const [website, setWebsite] = useState('')
  const [consent, setConsent] = useState(false)
  const [state, setState] = useState<{ sending: boolean; error: string | null; sent: number | null }>({ sending: false, error: null, sent: null })

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const slugs = (type: string) => [...selected].filter((x) => x.startsWith(`${type}:`)).map((x) => x.slice(type.length + 1))
    setState({ sending: true, error: null, sent: null })
    const r = await api.sendTm({ locale: k, plugins: slugs('plugins'), themes: slugs('themes'), customPlugins, customThemes, reviewed: reviewed.trim() || placeholder, wporg, slack, github, consent, website })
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
          {blocked && <p className="text-sm text-destructive">{blocked}</p>}
          {state.error && <Alert variant="destructive"><AlertTriangle aria-hidden="true" /><AlertDescription>{state.error}</AlertDescription></Alert>}
          {state.sent !== null && <Alert><CheckCircle2 aria-hidden="true" /><AlertDescription>Sent: {state.sent} {state.sent === 1 ? 'project' : 'projects'}. The maintainer will contact you on WordPress Slack.</AlertDescription></Alert>}
          <div>
            <Button type="submit" disabled={disabled || Boolean(blocked) || state.sending || count.paths === 0 || !consent}>
              <Send aria-hidden="true" />{state.sending ? 'Sending…' : 'Send to the maintainer'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
