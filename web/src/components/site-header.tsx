import { FileText } from 'lucide-react'
import { DevMode } from '@/components/dev-mode'
import { Search } from '@/components/search'
import { GitHubLink, REPO } from '@/components/github-link'
import { SettingsMenu } from '@/components/settings-menu'
import { Separator } from '@/components/ui/separator'
import { SidebarTrigger, useSidebar } from '@/components/ui/sidebar'
import type { Dashboard } from '@/hooks/use-dashboard'

export const VERSION = __APP_VERSION__
export const CHANGELOG = `${REPO}/blob/main/CHANGELOG.md`

// Full-width header above the sidebar: the logo and the sidebar toggle stay in one place.
export function SiteHeader({ d, title, locale }: { d: Dashboard; title: string; locale: string | null }) {
  const { isMobile, setOpenMobile } = useSidebar()
  return (
    <header className="sticky top-0 z-50 flex h-(--header-height) w-full shrink-0 items-center gap-1.5 border-b bg-background px-3 sm:gap-2">
      <SidebarTrigger />
      <Separator orientation="vertical" className="hidden data-[orientation=vertical]:h-4 sm:block" />
      <a
        href="./"
        className="flex min-w-0 items-center gap-2 rounded-md px-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        title="Start page: choose a locale"
        onClick={(e) => { e.preventDefault(); d.goHome(); if (isMobile) setOpenMobile(false) }}
      >
        <FileText className="size-5 shrink-0 text-primary" aria-hidden="true" />
        <span className="truncate font-semibold">GTE dashboard</span>
      </a>
      <a
        href={CHANGELOG}
        target="_blank"
        rel="noopener noreferrer"
        className="shrink-0 rounded-md px-1 font-mono text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring outline-none"
        title={`Version ${VERSION}: what changed`}
      >
        v{VERSION}
      </a>
      <Separator orientation="vertical" className="mx-1 hidden data-[orientation=vertical]:h-4 md:block" />
      <h1 className="hidden truncate font-medium md:block">{title}</h1>
      {locale && <span className="hidden truncate text-sm text-muted-foreground lg:inline">· {locale}</span>}
      <div className="ml-auto flex shrink-0 items-center gap-2"><Search d={d} /><DevMode onChange={d.reload} /><span className="hidden sm:contents"><GitHubLink /></span><SettingsMenu autoRefresh={d.autoRefresh} onAutoRefresh={d.setAutoRefresh} /></div>
    </header>
  )
}
