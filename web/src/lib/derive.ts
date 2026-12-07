import { applyBranchFilter, countTabs, latestBranches, splitRequests, type DoneMark } from './logic.ts'
import type { Extras, Order, Status } from './types.ts'

/** Numbers the sidebar and the overview share. `hidden`: the person's hidden project paths. */
/** `done`: the requests this browser marked done for the locale (link -> mark). */
export function derive(status: Status | null, extras: Extras | null, branches: 'latest' | 'all', order: Order, hidden: string[] = [], done: Record<string, DoneMark> = {}) {
  const shown = status ? applyBranchFilter(status.rows, branches, latestBranches(status.rows.map((r) => r.path))) : []
  const skip = new Set(hidden)
  const rows = shown.filter((r) => !skip.has(r.path))
  const reqs = extras?.requests?.data ?? null
  const split = reqs ? splitRequests(reqs, done) : null
  return {
    rows,
    /** Rows in this branch view that the person's list hides. */
    hidden: shown.length - rows.length,
    /** The rows in this branch view, hidden ones too (for the list editor). */
    shown,
    tabs: countTabs(rows),
    requests: split ? { open: split.waiting.length, noReply: split.waiting.filter((r) => r.comments === 0).length, done: split.done.length } : null,
    plugins: listCount(extras?.waiting.plugins[order].data?.length ?? null, extras?.waiting.plugins[order].pages ?? null),
    themes: listCount(extras?.waiting.themes[order].data?.length ?? null, extras?.waiting.themes[order].pages ?? null),
  }
}

const PAGE_SIZE = 24
const LIST_CAP = 100
/**
 * A queue's size from its first page (24 projects) and page count: exact on one page, else at
 * least the full pages before the last one, up to "100+". Unknown page count: a full page may have more.
 */
export function listCount(n: number | null, pages: number | null): string | null {
  if (n === null) return null
  if (pages === null) return n >= PAGE_SIZE ? `${n}+` : String(n)
  if (pages <= 1) return String(n)
  const least = (pages - 1) * n
  return least >= LIST_CAP ? `${LIST_CAP}+` : `${least}+`
}
