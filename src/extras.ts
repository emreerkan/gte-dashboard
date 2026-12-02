import { API_BASE } from './config.ts'
import type { HttpResult } from './client.ts'
import { mustPause, type Gate } from './gate.ts'
import { links, parseAnswer, splitLocaleKey, type SetStats } from './sets.ts'
import type { createJsonMap } from './store.ts'
import type { LocaleInfo } from './view.ts'
import { parseCards, parseRequestsFeed, parseStats, type Card, type ProjectType, type Request, type StatRow } from './wporg-pages.ts'

/**
 * Per-locale information beside the core table: open Polyglots requests, plugin and
 * theme waiting queues, and the top 500 summary. Fetched only when a person uses the
 * page (`onView`), through one serial queue per host, within a budget per host.
 */

export const MAKE_FEED = 'https://make.wordpress.org/polyglots/tag/'
export const LOCALE_BASE = 'https://translate.wordpress.org/locale/'
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
export const EXTRAS_MAX_AGE = { requests: 15 * MIN, waiting: HOUR, project: HOUR, stats: 6 * HOUR }
export const BUDGET_PER_HOUR = 120
const FEED_PAGE = 10
const FEED_MAX_PAGES = 3
/** Each plugin costs 4 API requests (one per sub-project). */
const MAX_REQUEST_PROJECTS = 8
const HISTORY_DAYS = 90
const LIST_MAX = 20
const TYPES: ProjectType[] = ['plugins', 'themes']
const ORDERS = { most: 'strings-waiting-and-fuzzy', oldest: 'strings-waiting-and-fuzzy-by-modified-date-asc' } as const
type Order = keyof typeof ORDERS

export type ExtrasEntry = { data: unknown; fetchedAt: number | null; error: string | null; errorAt: number | null }
type JsonMap = ReturnType<typeof createJsonMap<ExtrasEntry>>
type Host = { get: (url: string) => Promise<HttpResult>; gate: Gate }
type Snapshot = { day: string; at90: number; at100: number; total: number }

export type Panel<T> = { data: T | null; fetchedAt: number | null; error: string | null }
export type RequestCounts = { label: string; percent: number; waiting: number; fuzzy: number; untranslated: number; link: string }
/** `counts`: the 4 sub-projects of a plugin (waiting strings are often in a readme), one entry for a theme; empty when unknown. */
export type RequestView = Request & { counts: RequestCounts[] }
export type TopSummary = { total: number; at90: number; at100: number; near: StatRow[]; waiting: StatRow[]; change: { since: string; at90: number } | null }
export type ExtrasView = {
  requests: Panel<RequestView[]> | null
  waiting: Record<ProjectType, Record<Order, Panel<Card[]>>>
  top: Record<ProjectType, Panel<TopSummary>>
  queued: number
  pausedUntil: number | null
}

export type ExtrasOptions = {
  translate: Host
  make: Host
  map: JsonMap
  locale: (key: string) => LocaleInfo | null
  now?: () => number
  log?: (m: string) => void
}

type Task = { id: string; run: () => Promise<boolean> }

/** One serial queue per host; a task id is queued at most once. */
function createRunner(host: Host, now: () => number, log: (m: string) => void, name: string) {
  const queue: Task[] = []
  const spent: number[] = []
  let current: string | null = null
  let running: Promise<void> | null = null

  async function loop(): Promise<void> {
    await Promise.resolve()
    try {
      while (queue.length > 0 && !host.gate.paused()) {
        while (spent.length > 0 && spent[0] <= now() - HOUR) spent.shift()
        if (spent.length >= BUDGET_PER_HOUR) {
          log(`extras: ${name} budget of ${BUDGET_PER_HOUR}/h used; ${queue.length} source(s) stay old`)
          queue.length = 0
          break
        }
        const t = queue.shift()!
        current = t.id
        if (!(await t.run())) queue.length = 0
        current = null
      }
    } catch (err) {
      queue.length = 0
      log(`extras: ${name} run failed: ${(err as Error).message}`)
    } finally {
      current = null
      running = null
    }
  }

  return {
    add(t: Task): void {
      if (host.gate.paused() || t.id === current || queue.some((q) => q.id === t.id)) return
      queue.push(t)
      running ??= loop()
    },
    /** Counts one upstream request against the budget. */
    spend(): void {
      spent.push(now())
    },
    size: () => queue.length + (current ? 1 : 0),
    async idle(): Promise<void> {
      while (running) await running
    },
  }
}

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export function createExtras(o: ExtrasOptions) {
  const now = o.now ?? Date.now
  const log = o.log ?? console.log
  const tr = createRunner(o.translate, now, log, 'translate.wordpress.org')
  const mk = createRunner(o.make, now, log, 'make.wordpress.org')

  const entry = (id: string) => o.map.data.get(id)
  const lastAttempt = (id: string): number | null => {
    const e = entry(id)
    if (!e) return null
    const times = [e.fetchedAt, e.errorAt].filter((x): x is number => x !== null)
    return times.length ? Math.max(...times) : null
  }
  const old = (id: string, maxAge: number) => {
    const at = lastAttempt(id)
    return at === null || now() - at > maxAge
  }
  const saveOk = (id: string, data: unknown) => o.map.set(id, { data, fetchedAt: now(), error: null, errorAt: null })
  const saveError = (id: string, error: string) => {
    const prev = entry(id)
    o.map.set(id, { data: prev?.data ?? null, fetchedAt: prev?.fetchedAt ?? null, error, errorAt: now() })
  }

  /** Fetches one URL; false stops the host's queue (the host is paused). */
  async function fetchText(host: Host, runner: ReturnType<typeof createRunner>, id: string, url: string): Promise<string | false | null> {
    runner.spend()
    const r = await host.get(url)
    if (r.ok) return r.body
    log(`extras: ${id}: ${r.error}`)
    saveError(id, r.error)
    if (mustPause(r)) {
      host.gate.pause(r.retryAfterMs)
      return false
    }
    return null
  }

  /** Runs a parser; a parse failure is recorded on the source and does not pause the host. */
  function parsed<T>(id: string, parse: () => T): T | null {
    try {
      return parse()
    } catch (err) {
      log(`extras: ${id}: ${(err as Error).message}`)
      saveError(id, (err as Error).message === 'source changed' ? 'source changed' : 'bad answer')
      return null
    }
  }

  function requestsTask(info: LocaleInfo & { wpLocale: string }): Task {
    const id = `requests:${info.wpLocale}`
    return {
      id,
      run: async () => {
        const all: Request[] = []
        for (let page = 1; page <= FEED_MAX_PAGES; page++) {
          const url = `${MAKE_FEED}${info.wpLocale}/feed/?resolved=unresolved${page > 1 ? `&paged=${page}` : ''}`
          mk.spend()
          const r = await o.make.get(url)
          if (!r.ok && page > 1 && r.status === 404) break // past the last page
          if (!r.ok) {
            log(`extras: ${id}: ${r.error}`)
            saveError(id, r.error)
            if (mustPause(r)) { o.make.gate.pause(r.retryAfterMs); return false }
            return true
          }
          const items = parsed(id, () => parseRequestsFeed(r.body))
          if (items === null) return true
          all.push(...items)
          if (items.length < FEED_PAGE) break
        }
        saveOk(id, all)
        queueRequestProjects(all)
        return true
      },
    }
  }

  /** API path of each part of a plugin or theme: plugins keep their strings in sub-projects. */
  const parts = (type: ProjectType, slug: string): { label: string; path: string }[] =>
    type === 'plugins'
      ? [['Stable', 'stable'], ['Dev', 'dev'], ['Stable readme', 'stable-readme'], ['Dev readme', 'dev-readme']].map(([label, sub]) => ({ label, path: `wp-plugins/${slug}/${sub}` }))
      : [{ label: 'Theme', path: `wp-themes/${slug}` }]

  function projectTask(path: string): Task {
    const id = `project:${path}`
    const url = `${API_BASE}${path}/`
    return {
      id,
      run: async () => {
        const body = await fetchText(o.translate, tr, id, url)
        if (body === false) return false
        if (body === null) return true
        const sets = parsed(id, () => parseAnswer(body))
        if (sets) saveOk(id, sets)
        return true
      },
    }
  }

  function queueRequestProjects(reqs: Request[]): void {
    for (const r of reqs.slice(0, MAX_REQUEST_PROJECTS)) {
      const p = r.projects[0]
      if (!p) continue
      for (const part of parts(p.type, p.slug)) if (old(`project:${part.path}`, EXTRAS_MAX_AGE.project)) tr.add(projectTask(part.path))
    }
  }

  function pageTask<T>(id: string, url: string, parse: (html: string) => T, after?: (data: T) => void): Task {
    return {
      id,
      run: async () => {
        const body = await fetchText(o.translate, tr, id, url)
        if (body === false) return false
        if (body === null) return true
        const data = parsed(id, () => parse(body))
        if (data !== null) {
          saveOk(id, data)
          after?.(data)
        }
        return true
      },
    }
  }

  function snapshot(key: string, type: ProjectType, rows: StatRow[]): void {
    const id = `history:${key}:${type}`
    const s = summary(rows)
    const day = utcDay(now())
    const prev = ((entry(id)?.data as Snapshot[] | null) ?? []).filter((x) => x.day !== day)
    const cutoff = utcDay(now() - HISTORY_DAYS * DAY)
    saveOk(id, [...prev.filter((x) => x.day >= cutoff), { day, at90: s.at90, at100: s.at100, total: s.total }])
  }

  function summary(rows: StatRow[]): { total: number; at90: number; at100: number } {
    return { total: rows.length, at90: rows.filter((r) => r.percent >= 90).length, at100: rows.filter((r) => r.percent >= 100).length }
  }

  function panel<T, U = T>(id: string, map?: (d: T) => U): Panel<U> {
    const e = entry(id)
    const data = e?.data === null || e?.data === undefined ? null : map ? map(e.data as T) : (e.data as U)
    return { data, fetchedAt: e?.fetchedAt ?? null, error: e?.error ?? null }
  }

  function top(key: string, type: ProjectType): Panel<TopSummary> {
    return panel<StatRow[], TopSummary>(`stats:${key}:${type}`, (rows) => {
      const s = summary(rows)
      const hist = (entry(`history:${key}:${type}`)?.data as Snapshot[] | null) ?? []
      const weekAgo = utcDay(now() - 7 * DAY)
      const base = hist.filter((x) => x.day <= weekAgo).at(-1)
      return {
        ...s,
        near: rows.filter((r) => r.percent >= 80 && r.percent < 90).sort((a, b) => a.untranslated - b.untranslated || b.installs - a.installs).slice(0, LIST_MAX),
        waiting: rows.filter((r) => r.waiting > 0).sort((a, b) => b.waiting - a.waiting).slice(0, LIST_MAX),
        change: base ? { since: base.day, at90: s.at90 - base.at90 } : null,
      }
    })
  }

  return {
    /** A person uses the page for `key`: queue the sources that are old. False for an unknown locale. */
    onView(key: string): boolean {
      const info = o.locale(key)
      if (!info) return false
      const { locale, slug } = splitLocaleKey(key)
      const base = `${LOCALE_BASE}${locale}/${slug}/`
      if (info.wpLocale) {
        const id = `requests:${info.wpLocale}`
        if (old(id, EXTRAS_MAX_AGE.requests)) mk.add(requestsTask({ ...info, wpLocale: info.wpLocale }))
        else queueRequestProjects((entry(id)?.data as Request[] | null) ?? [])
      }
      for (const type of TYPES) {
        for (const order of Object.keys(ORDERS) as Order[]) {
          const id = `waiting:${key}:${type}:${order}`
          if (old(id, EXTRAS_MAX_AGE.waiting)) tr.add(pageTask(id, `${base}wp-${type}/?filter=${ORDERS[order]}`, parseCards))
        }
      }
      for (const type of TYPES) {
        const id = `stats:${key}:${type}`
        if (old(id, EXTRAS_MAX_AGE.stats)) tr.add(pageTask(id, `${base}stats/${type}/`, parseStats, (rows) => snapshot(key, type, rows)))
      }
      return true
    },

    view(key: string): ExtrasView | null {
      const info = o.locale(key)
      if (!info) return null
      const { locale, slug } = splitLocaleKey(key)
      const counts = (r: Request): RequestCounts[] => {
        const p = r.projects[0]
        if (!p) return []
        return parts(p.type, p.slug).flatMap(({ label, path }) => {
          const sets = entry(`project:${path}`)?.data as SetStats[] | null | undefined
          const s = sets?.find((x) => x.locale === locale && x.slug === slug)
          return s ? [{ label, percent: s.percent, waiting: s.waiting, fuzzy: s.fuzzy, untranslated: s.untranslated, link: links(path, s).set }] : []
        })
      }
      const waiting = (type: ProjectType) => ({
        most: panel<Card[]>(`waiting:${key}:${type}:most`),
        oldest: panel<Card[]>(`waiting:${key}:${type}:oldest`),
      })
      return {
        requests: info.wpLocale ? panel<Request[], RequestView[]>(`requests:${info.wpLocale}`, (rs) => rs.map((r) => ({ ...r, counts: counts(r) }))) : null,
        waiting: { plugins: waiting('plugins'), themes: waiting('themes') },
        top: { plugins: top(key, 'plugins'), themes: top(key, 'themes') },
        queued: tr.size() + mk.size(),
        pausedUntil: o.translate.gate.pausedUntil() ?? o.make.gate.pausedUntil(),
      }
    },

    async idle(): Promise<void> {
      await Promise.all([mk.idle(), tr.idle()])
      await Promise.all([mk.idle(), tr.idle()])
    },
  }
}

export type Extras = ReturnType<typeof createExtras>
