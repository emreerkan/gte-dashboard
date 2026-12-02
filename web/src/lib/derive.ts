import { applyBranchFilter, countTabs, latestBranches } from './logic.ts'
import type { Extras, Order, Status } from './types.ts'

/** Numbers the sidebar and the overview share. */
export function derive(status: Status | null, extras: Extras | null, branches: 'latest' | 'all', order: Order) {
  const rows = status ? applyBranchFilter(status.rows, branches, latestBranches(status.rows.map((r) => r.path))) : []
  const reqs = extras?.requests?.data ?? null
  return {
    rows,
    tabs: countTabs(rows),
    requests: reqs ? { open: reqs.length, noReply: reqs.filter((r) => r.comments === 0).length } : null,
    plugins: extras?.waiting.plugins[order].data?.length ?? null,
    themes: extras?.waiting.themes[order].data?.length ?? null,
  }
}

/** The queue pages list the first page only (10 to 11 items): show "10+" there. */
export const listCount = (n: number | null) => (n === null ? null : n >= 10 ? '10+' : String(n))
