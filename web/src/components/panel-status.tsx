import { RefreshCw } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { durationText, formatAge } from '@/lib/logic'
import type { Panel } from '@/lib/types'

/** Older servers do not send their min age. */
const MIN_AGE_MS = 120_000

/** Data age, an "old" marker and the panel's own refresh button. Panels never refresh by themselves. */
export function PanelStatus({ panel, now, paused, readOnly = false, minAgeMs = MIN_AGE_MS, onRefresh }: { panel: Panel<unknown> | null; now: number; paused: boolean; readOnly?: boolean; minAgeMs?: number; onRefresh: () => void }) {
  if (!panel) return null
  const age = panel.fetchedAt === null ? null : now - panel.fetchedAt
  const old = age === null || age > panel.maxAge
  const recent = age !== null && age <= minAgeMs
  const disabled = panel.pending || paused || recent
  const why = panel.pending ? 'Loading…' : paused ? 'translate.wordpress.org asked us to slow down' : recent ? `Updated less than ${durationText(minAgeMs)} ago; next refresh at ${new Date(panel.fetchedAt! + minAgeMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Load the latest data for this panel'
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      {age === null ? <span>No data yet</span> : <span>Updated {formatAge(age) === 'now' ? 'just now' : `${formatAge(age)} ago`}</span>}
      {age !== null && old && <Badge variant="outline" className="border-amber-500/60 text-amber-700 dark:text-amber-400">Old</Badge>}
      {panel.error && <Badge variant="destructive" title={panel.error}>{panel.error === 'source changed' ? 'Source changed' : 'Last refresh failed'}</Badge>}
      {!readOnly && <Tooltip>
        <TooltipTrigger asChild>
          <span>
            <Button size="sm" variant={old && !disabled ? 'default' : 'outline'} disabled={disabled} onClick={onRefresh}>
              <RefreshCw className={panel.pending ? 'animate-spin' : ''} aria-hidden="true" />
              {age === null ? 'Load' : 'Refresh'}
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>{why}</TooltipContent>
      </Tooltip>}
    </div>
  )
}
