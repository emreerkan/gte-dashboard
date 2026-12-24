import { applyBranchFilter, countTabs, latestBranches, splitRequests, type DoneMark } from './logic.ts'
import type { Card, Extras, Order, Status } from './types.ts'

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
    /** more: the list is cut, so `open` is a lower bound ("30+"). */
    requests: split ? { open: split.waiting.length, noReply: split.waiting.filter((r) => r.comments === 0).length, done: split.done.length, more: extras?.requests?.more === true } : null,
    plugins: queueCount(queuePanel(extras, 'plugins', order)),
    themes: queueCount(queuePanel(extras, 'themes', order)),
    /** Strings of the core rows in this view (hidden rows left out). */
    totals: stringTotals(rows),
    pluginTotals: queueTotals(queuePanel(extras, 'plugins', order)),
    themeTotals: queueTotals(queuePanel(extras, 'themes', order)),
  }
}

type QueuePanel = { data: Card[] | null; pages?: number | null; loaded?: number | null }
/** Most first follows its pages (exact count and totals), so it is the source when it has data; else the shown order. */
function queuePanel(extras: Extras | null, type: 'plugins' | 'themes', order: Order): QueuePanel | null {
  const w = extras?.waiting[type]
  if (!w) return null
  return w.most?.data ? w.most : w[order] ?? null
}
const queueCount = (p: QueuePanel | null) => listCount(p?.data?.length ?? null, p?.pages ?? null, p?.loaded ?? 1)

type Strings = { waiting?: number | null; fuzzy?: number | null; untranslated?: number | null }
export function stringTotals(rows: Strings[]): { waiting: number; fuzzy: number; untranslated: number } {
  const sum = (k: keyof Strings) => rows.reduce((n, r) => n + (r[k] ?? 0), 0)
  return { waiting: sum('waiting'), fuzzy: sum('fuzzy'), untranslated: sum('untranslated') }
}

const CORE_DEV = ['wp/dev', 'wp/dev/admin', 'wp/dev/admin/network', 'wp/dev/cc']
/** Strings left in the four core development projects together; null until all four have data. */
export function coreLeft(rows: { path: string; left?: number | null }[]): number | null {
  const left = CORE_DEV.map((path) => rows.find((r) => r.path === path)?.left ?? null)
  return left.includes(null) ? null : left.reduce<number>((n, v) => n + v!, 0)
}

/** Waiting/fuzzy and remaining strings of a plugin or theme list; exact only when every page is loaded. */
export function queueTotals(p: QueuePanel | null): { waitingFuzzy: number; remaining: number; exact: boolean } | null {
  if (!p?.data) return null
  // The same rule as the count: exact when it has no '+'.
  const exact = !(listCount(p.data.length, p.pages ?? null, p.loaded ?? 1) ?? '').endsWith('+')
  return { waitingFuzzy: p.data.reduce((n, c) => n + c.waitingFuzzy, 0), remaining: p.data.reduce((n, c) => n + c.remaining, 0), exact }
}

const PAGE_SIZE = 24
const LIST_CAP = 100
/**
 * A queue's size from its loaded pages (24 projects each) and page count: exact when every page is loaded, else at
 * least the full pages before the last one, up to "100+". Unknown page count: a full page may have more.
 */
export function listCount(n: number | null, pages: number | null, loaded = 1): string | null {
  if (n === null) return null
  if (pages === null) return n >= PAGE_SIZE ? `${n}+` : String(n)
  if (pages <= 1 || loaded >= pages) return String(n)
  const least = Math.max(n, (pages - 1) * PAGE_SIZE)
  return least >= LIST_CAP ? `${LIST_CAP}+` : `${least}+`
}
