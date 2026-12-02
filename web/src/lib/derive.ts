import { applyBranchFilter, countTabs, latestBranches } from './logic.ts'
import type { Extras, Order, Status } from './types.ts'

/** Numbers the sidebar and the overview share. `hidden`: the person's hidden project paths. */
export function derive(status: Status | null, extras: Extras | null, branches: 'latest' | 'all', order: Order, hidden: string[] = []) {
  const shown = status ? applyBranchFilter(status.rows, branches, latestBranches(status.rows.map((r) => r.path))) : []
  const skip = new Set(hidden)
  const rows = shown.filter((r) => !skip.has(r.path))
  const reqs = extras?.requests?.data ?? null
  return {
    rows,
    /** Rows in this branch view that the person's list hides. */
    hidden: shown.length - rows.length,
    /** The rows in this branch view, hidden ones too (for the list editor). */
    shown,
    tabs: countTabs(rows),
    requests: reqs ? { open: reqs.length, noReply: reqs.filter((r) => r.comments === 0).length } : null,
    plugins: extras?.waiting.plugins[order].data?.length ?? null,
    themes: extras?.waiting.themes[order].data?.length ?? null,
  }
}

/** The queue pages list the first page only (10 to 11 items): show "10+" there. */
export const listCount = (n: number | null) => (n === null ? null : n >= 10 ? '10+' : String(n))
