import { TrendingDown, TrendingUp } from 'lucide-react'
import type { ReactNode } from 'react'
import type { TopSummary } from '@/lib/types'

export function Stat({ label, value, sub, icon }: { label: string; value: string; sub: string; icon?: ReactNode }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="flex items-center gap-1.5 text-2xl font-semibold tabular-nums">{value}{icon}</p>
      <p className="text-xs text-muted-foreground">{sub}</p>
    </div>
  )
}

/** Projects at 90 % or more: the change over 7 days (Top 500 page and overview). */
export function ChangeStat({ change }: { change: TopSummary['change'] }) {
  return (
    <Stat
      label="Change, 7 days"
      value={change ? `${change.at90 >= 0 ? '+' : ''}${change.at90}` : '–'}
      sub={change ? `since ${change.since}` : 'needs 7 days of data'}
      icon={change ? (change.at90 >= 0 ? <TrendingUp className="size-4 text-emerald-600" aria-hidden="true" /> : <TrendingDown className="size-4 text-red-600" aria-hidden="true" />) : null}
    />
  )
}
