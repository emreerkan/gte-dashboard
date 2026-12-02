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
  lastModified: string | null
  needsTranslation: boolean
  needsReview: boolean
  links: ReturnType<typeof links> | null
}

export type LocaleInfo = { key: string; name: string; wpLocale: string | null }

export type Status = {
  locale: LocaleInfo
  now: number
  refreshing: boolean
  pausedUntil: number | null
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
  const rows: Row[] = projects.map((p) => {
    const e = store.get(p.path)
    const base = { path: p.path, label: p.label, fetchedAt: e?.fetchedAt ?? null, error: e?.error ?? null, percent: null, waiting: null, untranslated: null, fuzzy: null, lastModified: null, needsTranslation: false, needsReview: false, links: null }
    if (!e?.sets) return { ...base, state: e?.error ? 'error' : 'loading', stale: false }
    anyData = true
    const stale = e.errorAt !== null && e.fetchedAt !== null && e.errorAt > e.fetchedAt
    const s = e.sets.find((x) => x.locale === locale && x.slug === slug)
    if (!s) return { ...base, state: 'no-set', stale }
    info ??= { key, name: s.name, wpLocale: s.wpLocale }
    if (info.wpLocale === null && s.wpLocale !== null) info.wpLocale = s.wpLocale
    return {
      ...base,
      state: 'ok',
      stale,
      percent: s.percent,
      waiting: s.waiting,
      untranslated: s.untranslated,
      fuzzy: s.fuzzy,
      lastModified: s.lastModified,
      needsTranslation: s.untranslated + s.fuzzy > 0,
      needsReview: s.waiting > 0,
      links: links(p.path, s),
    }
  })
  if (anyData && info === null) return null
  return { locale: info ?? { key, name: key, wpLocale: null }, now, refreshing: rs.running, pausedUntil: rs.pausedUntil, rows }
}
