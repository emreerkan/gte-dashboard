import { AlertTriangle } from 'lucide-react'
import { AppSidebar } from '@/components/app-sidebar'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Separator } from '@/components/ui/separator'
import { ThemeSwitcher } from '@/components/theme-switcher'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { useDashboard, type View } from '@/hooks/use-dashboard'
import { CoreView } from '@/views/core'
import { LinksView } from '@/views/links'
import { OverviewView } from '@/views/overview'
import { QueueView } from '@/views/queue'
import { RequestsView } from '@/views/requests'
import { TopView } from '@/views/top'

const TITLES: Record<View, string> = {
  overview: 'Overview', core: 'Projects', requests: 'Open requests', plugins: 'Plugins', themes: 'Themes', top: 'Top 500', links: 'Links & tools',
}

export default function App() {
  const d = useDashboard()
  const { ui, status, extras } = d
  const paused = status?.pausedUntil ?? extras?.pausedUntil ?? null
  const view: View = ui.locale || ui.view === 'links' ? ui.view : 'overview'
  return (
    <SidebarProvider>
      <AppSidebar d={d} />
      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
          <h1 className="font-medium">{TITLES[view]}</h1>
          {status && <span className="truncate text-sm text-muted-foreground">· {status.locale.name}{status.locale.wpLocale ? ` (${status.locale.wpLocale})` : ''}</span>}
          <div className="ml-auto"><ThemeSwitcher /></div>
        </header>
        <main className="flex flex-col gap-4 p-4 md:p-6">
          {d.error && <Alert variant="destructive"><AlertTriangle aria-hidden="true" /><AlertDescription>{d.error}</AlertDescription></Alert>}
          {paused && (
            <Alert><AlertTriangle aria-hidden="true" /><AlertDescription>translate.wordpress.org asked us to slow down. Refresh resumes at {new Date(paused).toLocaleTimeString()}.</AlertDescription></Alert>
          )}
          {view === 'overview' && <OverviewView d={d} />}
          {view === 'core' && <CoreView d={d} />}
          {view === 'requests' && <RequestsView d={d} />}
          {view === 'plugins' && <QueueView d={d} type="plugins" />}
          {view === 'themes' && <QueueView d={d} type="themes" />}
          {view === 'top' && <TopView d={d} />}
          {view === 'links' && <LinksView d={d} />}
          <p className="pt-4 text-xs text-muted-foreground">
            Data from <a target="_blank" rel="noreferrer" className="underline underline-offset-4" href="https://translate.wordpress.org/">translate.wordpress.org</a> and the <a target="_blank" rel="noreferrer" className="underline underline-offset-4" href="https://make.wordpress.org/polyglots/">Polyglots</a> site.
            Waiting = suggestions to review.
          </p>
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}
