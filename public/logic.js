// Pure helpers for the dashboard page. No DOM access; tested in test/logic.test.js.

/** @typedef {'work' | 'review' | 'translate' | 'all'} Tab */

const hasData = (row) => row.state === 'ok'

/** @param {Tab} tab */
export function filterRows(rows, tab) {
  switch (tab) {
    case 'review': return rows.filter((r) => r.needsReview)
    case 'translate': return rows.filter((r) => r.needsTranslation)
    case 'all': return rows.slice()
    default: return rows.filter((r) => r.needsReview || r.needsTranslation)
  }
}

export function countTabs(rows) {
  return {
    work: filterRows(rows, 'work').length,
    review: filterRows(rows, 'review').length,
    translate: filterRows(rows, 'translate').length,
    all: rows.length,
  }
}

const VALUE = {
  label: (r) => r.label,
  percent: (r) => r.percent,
  waiting: (r) => r.waiting,
  untranslated: (r) => r.untranslated,
  fuzzy: (r) => r.fuzzy,
  // Larger age = older = smaller fetchedAt.
  age: (r) => (r.fetchedAt === null ? Infinity : -r.fetchedAt),
}

/**
 * Returns a sorted copy. Rows without data (no-set, loading, error) always go
 * last. Key 'work': waiting desc, then untranslated + fuzzy desc, then label.
 * @param {'work' | keyof typeof VALUE} key
 * @param {'asc' | 'desc'} dir
 */
export function sortRows(rows, key, dir) {
  const sign = dir === 'asc' ? 1 : -1
  const byLabel = (a, b) => a.label.localeCompare(b.label, 'en')
  const cmp = key === 'work'
    ? (a, b) => sign * ((a.waiting - b.waiting) || ((a.untranslated + a.fuzzy) - (b.untranslated + b.fuzzy))) || byLabel(a, b)
    : key === 'label'
      ? (a, b) => sign * byLabel(a, b)
      : (a, b) => sign * (VALUE[key](a) - VALUE[key](b)) || byLabel(a, b)
  const withData = rows.filter(hasData).sort(cmp)
  const rest = rows.filter((r) => !hasData(r)).sort(byLabel)
  return [...withData, ...rest]
}

export function formatAge(ms) {
  if (ms < 60_000) return 'now'
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m`
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h`
  return `${Math.floor(ms / 86_400_000)}d`
}

export function localeFromSearch(search) {
  const v = new URLSearchParams(search).get('locale')
  return v ? v : null
}

/** 'wp/7.1.x/admin' -> '7.1.x'; null for wp/dev and non-core paths. */
export function branchOf(path) {
  const m = /^wp\/(\d+\.\d+\.x)(\/|$)/.exec(path)
  return m ? m[1] : null
}

const versionParts = (b) => b.split('.').slice(0, 2).map(Number)

/** The n highest branches among the paths, newest first. */
export function latestBranches(paths, n = 3) {
  const set = new Set(paths.map(branchOf).filter(Boolean))
  return [...set]
    .sort((a, b) => {
      const [a1, a2] = versionParts(a)
      const [b1, b2] = versionParts(b)
      return b1 - a1 || b2 - a2
    })
    .slice(0, n)
}

/** @param {'latest' | 'all'} mode */
export function applyBranchFilter(rows, mode, latest) {
  if (mode === 'all') return rows.slice()
  return rows.filter((r) => {
    const b = branchOf(r.path)
    return b === null || latest.includes(b)
  })
}

/** Tags requests so a late answer to an older request can be dropped. */
export function latestOnly() {
  let seq = 0
  return {
    next: () => ++seq,
    isCurrent: (token) => token === seq,
  }
}

/** Text for rows whose status is unknown (loading or failed first fetch), or null. */
export function unknownNote(rows) {
  const n = rows.filter((r) => r.state === 'loading' || r.state === 'error').length
  if (n === 0) return null
  return n === 1 ? '1 project has no data yet; it may also need work.' : `${n} projects have no data yet; they may also need work.`
}

/** True when an interaction should ask the server to refresh old data (first time, then once per `everyMs`). */
export function viewDue(last, now, everyMs) {
  return last === null || now - last >= everyMs
}
