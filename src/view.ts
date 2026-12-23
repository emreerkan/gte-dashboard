import type { Project } from './projects.ts'
import type { Refresher } from './refresher.ts'
import { links, localeKey, splitLocaleKey } from './sets.ts'
import type { Store } from './store.ts'

export type Row = {
  path: string
  label: string
  /** loading: never fetched; error: never fetched successfully; no-set: locale has no set here. */
  state: 'ok' | 'no-set' | 'loading' | 'error'
  /** Has data, but the last refresh after it failed. */
  stale: boolean
  fetchedAt: number | null
  error: string | null
  percent: number | null
  waiting: number | null
  untranslated: number | null
  fuzzy: number | null
  /** Strings without an approved translation, whatever their status. */
  left: number | null
  lastModified: string | null
  needsTranslation: boolean
  needsReview: boolean
  /** changesRequested: null unless some strings left are in none of the three counts. */
  links: (Omit<ReturnType<typeof links>, 'changesRequested'> & { changesRequested: string | null }) | null
  /** Place in a running refresh: being fetched now, waiting in the queue, or neither. */
  refresh: 'current' | 'queued' | null
}

export type LocaleInfo = { key: string; name: string; wpLocale: string | null }

export type Status = {
  locale: LocaleInfo
  now: number
  refreshing: boolean
  pausedUntil: number | null
  /** The running refresh (all projects, not only this locale's view). */
  progress: { done: number; total: number; etaMs: number } | null
  rows: Row[]
}

export function listLocales(projects: Project[], store: Store): LocaleInfo[] {
  const seen = new Map<string, LocaleInfo>()
  for (const p of projects) {
    for (const s of store.get(p.path)?.sets ?? []) {
      const key = localeKey(s.locale, s.slug)
      const info = seen.get(key)
      if (!info) seen.set(key, { key, name: s.name, wpLocale: s.wpLocale })
      else if (info.wpLocale === null && s.wpLocale !== null) info.wpLocale = s.wpLocale
    }
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, 'en') || a.key.localeCompare(b.key, 'en'))
}

/** Null when the store has data but no project has a set for `key`. */
export function buildStatus(key: string, projects: Project[], store: Store, rs: ReturnType<Refresher['state']>, now: number): Status | null {
  const { locale, slug } = splitLocaleKey(key)
  let info: LocaleInfo | null = null
  let anyData = false
  const queued = new Set(rs.progress?.queue)
  const rows: Row[] = projects.map((p) => {
    const e = store.get(p.path)
    const refresh: Row['refresh'] = rs.progress?.current === p.path ? 'current' : queued.has(p.path) ? 'queued' : null
    const base = { path: p.path, label: p.label, refresh, fetchedAt: e?.fetchedAt ?? null, error: e?.error ?? null, percent: null, waiting: null, untranslated: null, fuzzy: null, left: null, lastModified: null, needsTranslation: false, needsReview: false, links: null }
    if (!e?.sets) return { ...base, state: e?.error ? 'error' : 'loading', stale: false }
    anyData = true
    const stale = e.errorAt !== null && e.fetchedAt !== null && e.errorAt > e.fetchedAt
    const s = e.sets.find((x) => x.locale === locale && x.slug === slug)
    if (!s) return { ...base, state: 'no-set', stale }
    info ??= { key, name: s.name, wpLocale: s.wpLocale }
    if (info.wpLocale === null && s.wpLocale !== null) info.wpLocale = s.wpLocale
    const left = s.all - s.current
    // The API has no count for changes requested. One string can have several waiting suggestions, so the
    // three counts can add up to more than what is left; when they add up to less, the rest is held there.
    const held = left > s.waiting + s.untranslated + s.fuzzy
    const l = links(p.path, s)
    return {
      ...base,
      state: 'ok',
      stale,
      percent: s.percent,
      waiting: s.waiting,
      untranslated: s.untranslated,
      fuzzy: s.fuzzy,
      left,
      lastModified: s.lastModified,
      needsTranslation: s.untranslated + s.fuzzy > 0 || held,
      needsReview: s.waiting > 0,
      links: { ...l, changesRequested: held ? l.changesRequested : null },
    }
  })
  if (anyData && info === null) return null
  return { locale: info ?? { key, name: key, wpLocale: null }, now, refreshing: rs.running, pausedUntil: rs.pausedUntil, progress: rs.progress && { done: rs.progress.done, total: rs.progress.total, etaMs: rs.progress.etaMs }, rows }
}
