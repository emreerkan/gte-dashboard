import { TrendingDown, TrendingUp } from 'lucide-react'
import type { ReactNode } from 'react'
import type { TopSummary } from '@/lib/types'

/** `compact`: the small size for a card corner (overview). */
export function Stat({ label, value, sub, icon, compact }: { label: string; value: string; sub: string; icon?: ReactNode; compact?: boolean }) {
  return (
    <div className={compact ? 'rounded-lg border px-2.5 py-1.5' : 'rounded-lg border p-3'}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`flex items-center gap-1.5 font-semibold tabular-nums ${compact ? 'text-lg leading-tight' : 'text-2xl'}`}>{value}{icon}</p>
      <p className="text-xs text-muted-foreground">{sub}</p>
    </div>
  )
}

/** Projects at 90 % or more: the change over 7 days (Top 500 page and overview). */
export function ChangeStat({ change, compact }: { change: TopSummary['change']; compact?: boolean }) {
  return (
    <Stat
      compact={compact}
      label="Change, 7 days"
      value={change ? `${change.at90 >= 0 ? '+' : ''}${change.at90}` : '–'}
      sub={change ? `since ${change.since}` : 'needs 7 days of data'}
      icon={change ? (change.at90 >= 0 ? <TrendingUp className="size-4 text-emerald-600" aria-hidden="true" /> : <TrendingDown className="size-4 text-red-600" aria-hidden="true" />) : null}
    />
  )
}
