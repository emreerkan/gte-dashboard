import { BookOpen, FileText, Gauge, Inbox, LayoutDashboard, Palette, Plug, RefreshCw, Trophy, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { LocalePicker, localeLabel } from '@/components/locale-picker'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from '@/components/ui/sidebar'
import type { Dashboard, View } from '@/hooks/use-dashboard'
import { derive } from '@/lib/derive'
import { CORE_MAX_AGE_MS, coreLock, coreOldest, durationText, formatAge, formatEta, localeRefresh, queueText } from '@/lib/logic'
import { cn } from '@/lib/utils'

type Item = { view: View; label: string; icon: ReactNode; badge?: string | null; alert?: boolean }

export function AppSidebar({ d }: { d: Dashboard }) {
  const { ui, status, extras } = d
  // On a phone the sidebar is a sheet over the page: close it after a navigation.
  // The refresh buttons keep it open, because their result shows in the sidebar.
  const { isMobile, setOpenMobile } = useSidebar()
  const go = (f: () => void) => () => { f(); if (isMobile) setOpenMobile(false) }
  const x = derive(status, extras, ui.branches, ui.order, d.hidden, d.done)
  const items: Item[] = [
    { view: 'overview', label: 'Overview', icon: <LayoutDashboard /> },
    { view: 'core', label: 'Projects', icon: <Gauge />, badge: status ? String(x.tabs.work) : null, alert: x.tabs.work > 0 },
    { view: 'requests', label: 'Requests', icon: <Inbox />, badge: x.requests ? String(x.requests.open) : null, alert: (x.requests?.noReply ?? 0) > 0 },
    { view: 'plugins', label: 'Plugins', icon: <Plug />, badge: x.plugins },
    { view: 'themes', label: 'Themes', icon: <Palette />, badge: x.themes },
    { view: 'top', label: 'Top 500', icon: <Trophy /> },
    { view: 'links', label: 'Links & tools', icon: <BookOpen /> },
  ]
  // Old release branches refresh only once a day; the age shown is for the default view.
  const oldest = coreOldest(status?.rows ?? [])
  const old = oldest !== null && d.now() - oldest > CORE_MAX_AGE_MS
  const lock = coreLock(status?.rows ?? [], status?.minAgeMs, d.now())
  const hm = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

  return (
    <Sidebar>
      <SidebarHeader className="gap-3 p-3">
        <a
          href="./"
          className="flex items-center gap-2 rounded-md px-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          title="Start page: choose a locale"
          onClick={(e) => { e.preventDefault(); go(d.goHome)() }}
        >
          <FileText className="size-5 text-primary" aria-hidden="true" />
          <span className="font-semibold">GTE dashboard</span>
        </a>
        <LocalePicker locales={d.locales} value={ui.locale} onChange={(locale) => go(() => d.update({ locale, view: ui.view }))()} />
        {d.recent.length > 0 && (
          <nav aria-label="Recent locales" className="flex flex-wrap gap-1">
            {d.recent.map((k) => {
              const l = d.locales.find((x) => x.key === k)
              const on = k === ui.locale
              return (
                <span key={k} className={cn('inline-flex h-7 items-center rounded-md border text-xs', on ? 'border-primary bg-primary text-primary-foreground' : 'bg-background')}>
                  <button type="button" className="h-full pl-2 pr-1 font-mono" aria-current={on ? 'true' : undefined} title={l ? localeLabel(l) : k} onClick={on ? undefined : go(() => d.update({ locale: k, view: ui.view }))}>
                    {k}
                  </button>
                  <button type="button" className="inline-flex h-full items-center pr-1.5 pl-0.5 opacity-60 hover:opacity-100" aria-label={`Remove ${l?.name ?? k} from recent locales`} title="Remove from recent locales" onClick={() => d.removeRecentLocale(k)}>
                    <X className="size-3" aria-hidden="true" />
                  </button>
                </span>
              )
            })}
          </nav>
        )}
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Locale</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((it) => (
                <SidebarMenuItem key={it.view}>
                  <SidebarMenuButton isActive={ui.view === it.view} onClick={go(() => d.update({ view: it.view }))} disabled={!ui.locale && it.view !== 'overview' && it.view !== 'links'}>
                    {it.icon}
                    <span>{it.label}</span>
                  </SidebarMenuButton>
                  {it.badge != null && (
                    <SidebarMenuBadge className={cn(it.alert && 'bg-amber-500/15 text-amber-700 dark:text-amber-400')}>{it.badge}</SidebarMenuBadge>
                  )}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      {status && (
        <SidebarFooter className="gap-2 p-3 text-xs text-muted-foreground">
          <p className="flex items-center gap-2">
            Core data: {oldest === null ? 'loading' : `oldest ${formatAge(d.now() - oldest)}`}
            {old && !status.refreshing && <Badge variant="outline" className="border-amber-500/60 text-amber-700 dark:text-amber-400">Old</Badge>}
          </p>
          {status.progress && !d.pausedUntil && (
            <div className="grid gap-1.5" role="status" aria-live="polite">
              <p className="text-foreground">
                Updating {status.progress.done} of {status.progress.total} · {formatEta(status.progress.etaMs)}
              </p>
              <Progress value={(100 * status.progress.done) / Math.max(1, status.progress.total)} aria-label="Core data refresh" />
            </div>
          )}
          {d.pausedUntil && (
            <p className="text-amber-700 dark:text-amber-400" role="status">
              translate.wordpress.org asked us to wait · resumes at {new Date(d.pausedUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </p>
          )}
          {d.readOnly ? (
            <p className="text-amber-700 dark:text-amber-400" role="status">Read-only for now: refresh is off. You see the last saved data.</p>
          ) : (<>
          <p>
            {status.autoRefresh ? 'Old core data also refreshes when you use the page.' : 'Core data refreshes when someone presses Refresh core data; one refresh serves every locale.'}{' '}
            {status.minAgeMs ? `After a refresh, core data stays locked for ${durationText(status.minAgeMs)}.` : ''}{' '}
            Refresh locale data loads every panel of this locale; each panel also has its own button.
          </p>
          <Button size="sm" variant={old && !lock.locked && !status.refreshing && !d.pausedUntil ? 'default' : 'outline'} disabled={lock.locked || status.refreshing || Boolean(d.pausedUntil)} onClick={d.refreshAll}>
            <RefreshCw className={status.refreshing ? 'animate-spin' : ''} aria-hidden="true" /> Refresh core data
          </Button>
          {lock.locked && lock.until !== null && !status.refreshing && <p>Core data is locked until {hm(lock.until)}.</p>}
          {ui.locale && <LocaleRefreshButton d={d} />}
          </>)}
        </SidebarFooter>
      )}
    </Sidebar>
  )
}

/** Every locale panel (requests, plugins, themes, top 500) in one press. */
function LocaleRefreshButton({ d }: { d: Dashboard }) {
  const s = localeRefresh(d.extras && { ...d.extras, pausedUntil: d.pausedUntil }, d.now())
  const queued = queueText(d.extras?.queue)
  return (
    <>
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="grid">
          <Button size="sm" variant={s.old && !s.disabled ? 'default' : 'outline'} disabled={s.disabled} onClick={d.refreshLocale}>
            <RefreshCw className={s.pending ? 'animate-spin' : ''} aria-hidden="true" /> Refresh locale data
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent>{s.why}</TooltipContent>
    </Tooltip>
    {queued && <p role="status" aria-live="polite">{queued}. One shared queue serves every locale, one request at a time.</p>}
    </>
  )
}
