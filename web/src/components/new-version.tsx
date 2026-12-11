import { RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CHANGELOG, VERSION } from '@/components/site-header'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { VERSION_CHECK_MS, checkDue, newRelease, pageBuild, type Release } from '@/lib/version'

/**
 * Bottom-right notice after a deploy: this tab runs an old build. It asks GET /api/version when
 * the tab comes back to the front and every 10 minutes. It has no close button on purpose:
 * an old tab must not stay old. The Vite dev server has no build ID, so it never shows there.
 */
export function NewVersion() {
  const [release, setRelease] = useState<Release | null>(null)

  useEffect(() => {
    const own = pageBuild([...document.scripts].map((s) => s.src))
    if (!own) return
    let last = 0
    let found = false
    const check = async () => {
      if (found || document.visibilityState !== 'visible' || !checkDue(last, Date.now())) return
      last = Date.now()
      try {
        const { body } = await api.version()
        const r = body ? newRelease(own, VERSION, body) : null
        if (r) { found = true; setRelease(r) }
      } catch { /* offline: try again at the next check */ }
    }
    const timer = setInterval(check, VERSION_CHECK_MS)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
    }
  }, [])

  if (!release) return null
  return (
    <div role="status" className="fixed right-4 bottom-4 z-50 w-[calc(100vw-2rem)] max-w-sm rounded-lg border bg-popover p-4 text-popover-foreground shadow-lg">
      <p className="font-medium">A new version of the dashboard is available</p>
      <p className="mt-1 text-sm text-muted-foreground">
        {release.bumped ? `Version ${release.version}. Refresh the page to get it.` : 'Refresh the page to get the latest changes.'}
      </p>
      <div className="mt-3 flex gap-2">
        <Button size="sm" onClick={() => location.reload()}><RefreshCw aria-hidden="true" />Refresh</Button>
        {release.bumped && (
          <Button size="sm" variant="outline" asChild>
            <a href={CHANGELOG} target="_blank" rel="noopener noreferrer">What changed</a>
          </Button>
        )}
      </div>
    </div>
  )
}
