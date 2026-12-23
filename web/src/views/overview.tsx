import { ArrowRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { LocalePicker } from '@/components/locale-picker'
import { ChangeStat } from '@/components/stat'
import { Card, CardContent, CardAction, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import type { Dashboard, View } from '@/hooks/use-dashboard'
import { coreLeft, derive } from '@/lib/derive'
import { CORE_MAX_AGE_MS, coreOldest, formatAge } from '@/lib/logic'
import type { Panel } from '@/lib/types'

export function OverviewView({ d }: { d: Dashboard }) {
  const { ui, status, extras } = d
  if (!ui.locale) {
    return (
      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle>Choose your locale</CardTitle>
          <CardDescription>See which WordPress core projects, requests, plugins and themes need translation or review.</CardDescription>
        </CardHeader>
        <CardContent><LocalePicker locales={d.locales} value={null} onChange={(locale) => d.update({ locale })} /></CardContent>
      </Card>
    )
  }
  const x = derive(status, extras, ui.branches, ui.order, d.hidden, d.done)
  const now = d.now()
  const left = coreLeft(status?.rows ?? [])
  const oldest = coreOldest(status?.rows ?? [])
  const coreFoot = oldest === null ? 'No data yet' : `Updated ${formatAge(now - oldest)} ago${now - oldest > CORE_MAX_AGE_MS ? ' · old' : ''}`
  const age = (p: Panel<unknown> | null | undefined) =>
    !p || p.fetchedAt === null ? 'No data yet' : `Updated ${formatAge(now - p.fetchedAt)} ago${now - p.fetchedAt > p.maxAge ? ' · old' : ''}`
  const top = extras?.top
  const n = (v: number) => v.toLocaleString('en')
  const queueDetail = (t: typeof x.pluginTotals, page: string) =>
    t === null ? `Press Load on the ${page} page` : (
      <>
        <span className="tabular-nums">{t.exact ? '' : 'at least '}{n(t.waitingFuzzy)}</span> waiting or fuzzy · <span className="tabular-nums">{t.exact ? '' : 'at least '}{n(t.remaining)}</span> remaining strings
      </>
    )
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <Summary d={d} view="core" title="Projects" value={status ? String(x.tabs.work) : '…'} unit="projects need work"
        detail={status ? (
          <>
            <p>{x.tabs.review} to review · {x.tabs.translate} to translate ({ui.branches === 'latest' ? 'latest 3 branches' : 'all branches'})</p>
            <p><span className="tabular-nums">{n(x.totals.waiting)}</span> waiting · <span className="tabular-nums">{n(x.totals.fuzzy)}</span> fuzzy · <span className="tabular-nums">{n(x.totals.untranslated)}</span> untranslated strings</p>
            {left !== null && <p><span className="tabular-nums">{n(left)}</span> left in WordPress core (development)</p>}
          </>
        ) : 'Loading…'}
        foot={coreFoot} alert={x.tabs.work > 0} />
      <Summary d={d} view="requests" title="Open requests" value={x.requests ? `${x.requests.open}${x.requests.more ? '+' : ''}` : '–'} unit="open"
        detail={x.requests ? `${x.requests.noReply} without a reply${x.requests.done ? ` · ${x.requests.done} done` : ''}` : 'Press Load on the Requests page'} foot={age(extras?.requests)} alert={(x.requests?.noReply ?? 0) > 0} />
      <Summary d={d} view="plugins" title="Plugins" value={x.plugins ?? '–'} unit="with waiting or fuzzy strings"
        detail={queueDetail(x.pluginTotals, 'Plugins')} foot={age(extras?.waiting.plugins.most.data ? extras.waiting.plugins.most : extras?.waiting.plugins[ui.order])} />
      <Summary d={d} view="themes" title="Themes" value={x.themes ?? '–'} unit="with waiting or fuzzy strings"
        detail={queueDetail(x.themeTotals, 'Themes')} foot={age(extras?.waiting.themes.most.data ? extras.waiting.themes.most : extras?.waiting.themes[ui.order])} />
      <Summary d={d} view="top" title="Top 500 plugins" value={top?.plugins.data ? String(top.plugins.data.at90) : '–'} unit="at 90 % or more"
        detail={top?.plugins.data ? `${top.plugins.data.near.length} close to 90 % · ${top.plugins.data.waiting.length} with waiting strings` : 'Press Load on the Top 500 page'}
        aside={top?.plugins.data?.change ? <ChangeStat compact change={top.plugins.data.change} /> : null} foot={age(top?.plugins)} />
      <Summary d={d} view="top" title="Top 500 themes" value={top?.themes.data ? String(top.themes.data.at90) : '–'} unit="at 90 % or more"
        detail={top?.themes.data ? `${top.themes.data.near.length} close to 90 % · ${top.themes.data.waiting.length} with waiting strings` : 'Press Load on the Top 500 page'}
        aside={top?.themes.data?.change ? <ChangeStat compact change={top.themes.data.change} /> : null} foot={age(top?.themes)} />
    </div>
  )
}

/** `aside`: a small box at the top right of the card (the Top 500 change). */
function Summary({ d, view, title, value, unit, detail, foot, alert, aside }: { d: Dashboard; view: View; title: string; value: string; unit: string; detail: ReactNode; foot: string; alert?: boolean; aside?: ReactNode }) {
  return (
    <Card className="cursor-pointer transition-colors hover:bg-muted/40" onClick={() => d.update({ view })}>
      <CardHeader>
        <CardDescription>{title}</CardDescription>
        <CardTitle className="flex items-baseline gap-2">
          <span className={`text-3xl tabular-nums ${alert ? 'text-amber-700 dark:text-amber-400' : ''}`}>{value}</span>
          <span className="text-sm font-normal text-muted-foreground">{unit}</span>
        </CardTitle>
        {aside && <CardAction>{aside}</CardAction>}
      </CardHeader>
      <CardContent className="flex-1 text-sm text-muted-foreground">{detail}</CardContent>
      <CardFooter className="justify-between text-xs text-muted-foreground">
        <span>{foot}</span>
        <button type="button" className="inline-flex items-center gap-1 text-primary" onClick={(e) => { e.stopPropagation(); d.update({ view }) }}>
          Open <ArrowRight className="size-3" aria-hidden="true" />
        </button>
      </CardFooter>
    </Card>
  )
}
