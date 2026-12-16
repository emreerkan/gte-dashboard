import { API_BASE } from './config.ts'
import type { Client, HttpResult, RequestKind } from './client.ts'
import { mustPause, type Gate } from './gate.ts'
import { links, parseAnswer, splitLocaleKey, type SetStats } from './sets.ts'
import type { createJsonMap } from './store.ts'
import type { LocaleInfo } from './view.ts'
import { parseCards, parsePageCount, parseRequestsFeed, parseStats, parseSubProjects, type Card, type ProjectType, type Request, type StatRow, type SubProjectRow } from './wporg-pages.ts'

/**
 * Per-locale information beside the core table: open Polyglots requests, plugin and
 * theme waiting queues, and the top 500 summary. Nothing is fetched by itself: a person
 * presses a panel's refresh button (`refresh`), which refreshes only that panel, through
 * one serial queue per host, within a budget per host. `maxAge` only marks data as old.
 */

export const MAKE_FEED = 'https://make.wordpress.org/polyglots/tag/'
export const LOCALE_BASE = 'https://translate.wordpress.org/locale/'
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
/** After this age the page marks a panel as old. */
export const EXTRAS_MAX_AGE = { requests: 15 * MIN, waiting: HOUR, stats: 6 * HOUR }
/** A refresh button does nothing for data younger than this. */
export const EXTRAS_MIN_AGE = 2 * MIN
export const BUDGET_PER_HOUR = 120
/** Enough for every panel of about 30 locales at once (duplicates are never queued). */
const MAX_QUEUE = 300
/** The night run's upper estimate of translate.wordpress.org requests for one locale (feed pages go to make.wordpress.org and are not in it): 8 request plugins x 4, 4 lists (+4 more pages for each Most first list), 2 stats. */
const LOCALE_COST = 48
/** Requests per hour the night run leaves for people's button presses. */
const PEOPLE_RESERVE = 40
const FEED_PAGE = 10
/** 100 posts: enough for almost every locale. Feed pages go to make.wordpress.org, not to translate.wordpress.org. */
const FEED_MAX_PAGES = 10
/** Each plugin costs 4 API requests (one per sub-project), or 1 locale page with `requestCounts: 'page'`. */
const MAX_REQUEST_PROJECTS = 8
const HISTORY_DAYS = 90
const LIST_MAX = 20
/** Most first lists follow their pages when there are at most this many (24 projects each): exact count and totals. */
const WAITING_MAX_PAGES = 5
const NEXT_MAX = 10
const TYPES: ProjectType[] = ['plugins', 'themes']
const ORDERS = { most: 'strings-waiting-and-fuzzy', oldest: 'strings-waiting-and-fuzzy-by-modified-date-asc' } as const
type Order = keyof typeof ORDERS
const ALL_SOURCES: Source[] = ['requests', 'waiting:plugins:most', 'waiting:plugins:oldest', 'waiting:themes:most', 'waiting:themes:oldest', 'stats:plugins', 'stats:themes']

export type ExtrasEntry = { data: unknown; fetchedAt: number | null; error: string | null; errorAt: number | null }
type JsonMap = ReturnType<typeof createJsonMap<ExtrasEntry>>
/** `startAt`: the client's schedule (gap and ceiling) for the queue time estimate; without it, one gap per task. */
type Host = { get: (url: string) => Promise<HttpResult>; startAt?: Client['startAt']; gate: Gate }
type Snapshot = { day: string; at90: number; at100: number; total: number }

export type Panel<T> = { data: T | null; fetchedAt: number | null; error: string | null; maxAge: number; pending: boolean }
export type Source = 'requests' | 'requests:feed' | `waiting:${ProjectType}:${Order}` | `stats:${ProjectType}`
export type RefreshResult = 'queued' | 'fresh' | 'paused' | 'busy' | 'unknown'
export type RequestCounts = { label: string; percent: number; waiting: number; fuzzy: number; untranslated: number; link: string }
/** `counts`: the 4 sub-projects of a plugin (waiting strings are often in a readme), one entry for a theme; empty when unknown. */
export type RequestView = Request & { counts: RequestCounts[] }
/** next: what to work on when near and waiting are both empty (see nextUp). */
export type TopSummary = { total: number; at90: number; at100: number; near: StatRow[]; waiting: StatRow[]; next: StatRow[]; change: { since: string; at90: number } | null }
export type ExtrasView = {
  /**
   * listPending: the request list itself is loading (pending also covers the plugin counts, which can take minutes).
   * more: the last feed page read was full, so the tag has more unresolved posts than the list holds (the oldest are left out).
   */
  requests: (Panel<RequestView[]> & { listPending: boolean; more: boolean }) | null
  /** `pages`: the queue's page count (24 projects per page); `loaded`: pages in `data` (Most first follows up to 5); null until loaded. */
  waiting: Record<ProjectType, Record<Order, Panel<Card[]> & { pages: number | null; loaded: number | null; listPending: boolean }>>
  top: Record<ProjectType, Panel<TopSummary>>
  pausedUntil: number | null
  /** A refresh button does nothing for data younger than this. */
  minAgeMs: number
  /** This locale's place in the translate.wordpress.org queue; null when it has nothing queued. */
  queue: { ahead: number; etaMs: number } | null
}

export type ExtrasOptions = {
  translate: Host
  make: Host
  map: JsonMap
  locale: (key: string) => LocaleInfo | null
  now?: () => number
  log?: (m: string) => void
  sleep?: (ms: number) => Promise<void>
  /** The client's gap between requests: for the queue time estimate (one gap after the last task starts). */
  gapMs?: number
  /** At most this many tasks wait per host; a press over it is answered `busy`. */
  maxQueue?: number
  /** A refresh button does nothing for data younger than this. Default EXTRAS_MIN_AGE. */
  minAgeMs?: number
  /**
   * Where the Requests panel gets a plugin's counts. `api`: 4 API calls (one per sub-project).
   * `page`: 1 locale page (HTML, all 4 sub-projects, this locale only). Themes always use the API (1 call).
   */
  requestCounts?: RequestCountsSource
}

export type RequestCountsSource = 'api' | 'page'

type Task = { id: string; run: () => Promise<boolean> }

/**
 * One serial queue per host, shared by every person; a task id is queued at most once.
 * Over the hourly budget the queue waits for room (nothing is dropped); a pause (429, block)
 * still empties it.
 */
function createRunner(host: Host, o: { now: () => number; log: (m: string) => void; sleep: (ms: number) => Promise<void>; maxQueue: number }, name: string) {
  const queue: Task[] = []
  let current: string | null = null
  let running: Promise<void> | null = null
  /** While the queue waits for budget room: when it goes on. */
  let waitUntil: number | null = null

  async function loop(): Promise<void> {
    await Promise.resolve()
    try {
      while (queue.length > 0 && !host.gate.paused()) {
        // The budget lives in the host's gate, so it survives a restart.
        const room = host.gate.roomAt(BUDGET_PER_HOUR)
        if (room !== null) {
          if (waitUntil === null) o.log(`extras: ${name} budget of ${BUDGET_PER_HOUR}/h used; ${queue.length} source(s) wait until ${new Date(room).toISOString()}`)
          waitUntil = room
          await o.sleep(Math.max(1000, room - o.now()))
          continue
        }
        waitUntil = null
        const t = queue.shift()!
        current = t.id
        if (!(await t.run())) queue.length = 0
        current = null
      }
    } catch (err) {
      queue.length = 0
      o.log(`extras: ${name} run failed: ${(err as Error).message}`)
    } finally {
      current = null
      running = null
      waitUntil = null
    }
  }

  return {
    /** False when the queue is full (the task is not queued). */
    add(t: Task): boolean {
      if (host.gate.paused() || t.id === current || queue.some((q) => q.id === t.id)) return true
      if (queue.length >= o.maxQueue) {
        o.log(`extras: ${name} queue is full (${o.maxQueue}); ${t.id} not queued`)
        return false
      }
      queue.push(t)
      running ??= loop()
      return true
    },
    /** Counts one upstream request against the budget. */
    spend(): void {
      host.gate.spend()
    },
    has: (id: string) => id === current || queue.some((q) => q.id === id),
    running: () => current !== null,
    busy: (prefix: string) => (current?.startsWith(prefix) ?? false) || queue.some((q) => q.id.startsWith(prefix)),
    /** Task ids in order: the running one first. */
    ids: (): string[] => [...(current ? [current] : []), ...queue.map((q) => q.id)],
    waitUntil: () => waitUntil,
    async idle(): Promise<void> {
      while (running) await running
    },
  }
}

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export function createExtras(o: ExtrasOptions) {
  const now = o.now ?? Date.now
  const log = o.log ?? console.log
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const gapMs = o.gapMs ?? 10_000
  const minAgeDefault = o.minAgeMs ?? EXTRAS_MIN_AGE
  const countsFrom: RequestCountsSource = o.requestCounts ?? 'api'
  const runnerOpts = { now, log, sleep, maxQueue: o.maxQueue ?? MAX_QUEUE }
  const tr = createRunner(o.translate, runnerOpts, 'translate.wordpress.org')
  const mk = createRunner(o.make, runnerOpts, 'make.wordpress.org')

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
      host.gate.pause(r.retryAfterMs, r.status)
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

  /** `counts`: also queue the API calls for the plugin and theme counts (up to 4 per request). */
  function requestsTask(info: LocaleInfo & { wpLocale: string }, counts = true): Task {
    const key = info.key
    const id = `requests:${info.wpLocale}`
    return {
      id,
      run: async () => {
        const all: Request[] = []
        let more = false
        for (let page = 1; page <= FEED_MAX_PAGES; page++) {
          const url = `${MAKE_FEED}${info.wpLocale}/feed/?resolved=unresolved${page > 1 ? `&paged=${page}` : ''}`
          mk.spend()
          const r = await o.make.get(url)
          if (!r.ok && page > 1 && r.status === 404) break // past the last page
          if (!r.ok) {
            log(`extras: ${id}: ${r.error}`)
            saveError(id, r.error)
            if (mustPause(r)) { o.make.gate.pause(r.retryAfterMs, r.status); return false }
            return true
          }
          const items = parsed(id, () => parseRequestsFeed(r.body))
          if (items === null) return true
          all.push(...items)
          if (items.length < FEED_PAGE) break
          more = page === FEED_MAX_PAGES
        }
        saveOk(`more:${id}`, more)
        saveOk(id, all)
        if (counts) queueRequestProjects(key, all)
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

  /** The locale page of one plugin: its 4 sub-projects in one request, for one locale. */
  const pageId = (key: string, slug: string) => `projpage:${key}:${slug}`

  function queueRequestProjects(key: string, reqs: Request[]): void {
    const { locale, slug: localeSlug } = splitLocaleKey(key)
    for (const r of reqs.slice(0, MAX_REQUEST_PROJECTS)) {
      const p = r.projects[0]
      if (!p) continue
      if (countsFrom === 'page' && p.type === 'plugins') {
        const id = pageId(key, p.slug)
        if (old(id, minAgeDefault)) tr.add(pageTask(id, `${LOCALE_BASE}${locale}/${localeSlug}/wp-plugins/${p.slug}/`, parseSubProjects, undefined, true, true))
        continue
      }
      for (const part of parts(p.type, p.slug)) if (old(`project:${part.path}`, minAgeDefault)) tr.add(projectTask(part.path))
    }
  }

  /**
   * `keep: false`: the data goes only to `after` (a later page of a list), not under its own id.
   * `fresh: true`: a cache-busting parameter, so the page cache cannot answer. Only the plugin pages of
   * the Requests panel use it. Queue and Top 500 pages go through the edge cache (since 2026-12-14:
   * 429s came on them at 5 pages in 60 min, and a copy some minutes old is fine for a list).
   */
  function pageTask<T>(id: string, url: string, parse: (html: string) => T, after?: (data: T) => void, keep = true, fresh = false): Task {
    return {
      id,
      run: async () => {
        // translate.wordpress.org has a page cache (x-nc): without this, a refresh can save a minutes-old copy.
        const body = await fetchText(o.translate, tr, id, fresh ? `${url}${url.includes('?') ? '&' : '?'}_=${now()}` : url)
        if (body === false) return false
        if (body === null) return true
        const data = parsed(id, () => parse(body))
        if (data !== null) {
          if (keep) saveOk(id, data)
          after?.(data)
        }
        return true
      },
    }
  }

  /**
   * Page k of a Most first list, queued after page k-1 (so other people's pages are not held
   * up): only while the list has at most WAITING_MAX_PAGES. A failed page ends the chain; a
   * page whose previous page is not the last one loaded (a newer page 1 started again) is dropped.
   */
  function nextWaitingPage(id: string, url: string, k: number): void {
    const pages = (entry(`pages:${id}`)?.data as number | undefined) ?? 1
    if (k > pages || pages > WAITING_MAX_PAGES) return
    tr.add(pageTask(`${id}@${k}`, `${url}&page=${k}`, parseCards, (cards) => {
      if ((entry(`loaded:${id}`)?.data as number | undefined) !== k - 1) return
      const have = (entry(id)?.data as Card[] | null) ?? []
      const seen = new Set(have.map((c) => c.slug))
      saveOk(id, [...have, ...cards.filter((c) => !seen.has(c.slug))])
      saveOk(`loaded:${id}`, k)
      nextWaitingPage(id, url, k + 1)
    }, false))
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

  function panel<T, U = T>(id: string, maxAge: number, pending: boolean, map?: (d: T) => U): Panel<U> {
    const e = entry(id)
    const data = e?.data === null || e?.data === undefined ? null : map ? map(e.data as T) : (e.data as U)
    return { data, fetchedAt: e?.fetchedAt ?? null, error: e?.error ?? null, maxAge, pending }
  }

  function top(key: string, type: ProjectType): Panel<TopSummary> {
    const id = `stats:${key}:${type}`
    return panel<StatRow[], TopSummary>(id, EXTRAS_MAX_AGE.stats, tr.has(id), (rows) => {
      const s = summary(rows)
      const hist = (entry(`history:${key}:${type}`)?.data as Snapshot[] | null) ?? []
      const weekAgo = utcDay(now() - 7 * DAY)
      const base = hist.filter((x) => x.day <= weekAgo).at(-1)
      return {
        ...s,
        near: rows.filter((r) => r.percent >= 80 && r.percent < 90).sort((a, b) => a.untranslated - b.untranslated || b.installs - a.installs).slice(0, LIST_MAX),
        waiting: rows.filter((r) => r.waiting > 0).sort((a, b) => b.waiting - a.waiting).slice(0, LIST_MAX),
        next: nextUp(rows, NEXT_MAX),
        change: base ? { since: base.day, at90: s.at90 - base.at90 } : null,
      }
    })
  }

  /** Tasks ahead of the locale's first page, and the time until its last one is done (it starts, plus one gap). */
  function queuePlace(key: string): { ahead: number; etaMs: number } | null {
    const ids = tr.ids()
    const mine = ids.map((id, i) => (id.startsWith(`waiting:${key}:`) || id.startsWith(`stats:${key}:`) ? i : -1)).filter((i) => i >= 0)
    if (mine.length === 0) return null
    const last = mine[mine.length - 1]
    const from = Math.max(now(), tr.waitUntil() ?? now())
    // One request per task: an API call for `project:`, else a page. The running task's request is already in the client.
    const kinds = ids.slice(tr.running() ? 1 : 0, last + 1).map((id): RequestKind => (id.startsWith('project:') ? 'api' : 'page'))
    const at = o.translate.startAt?.(kinds, from) ?? from + last * gapMs
    return { ahead: mine[0], etaMs: Math.max(0, at + gapMs - now()) }
  }

  return {
    /** A refresh button: queue exactly one panel's source, unless it is younger than minAge. */
    refresh(key: string, source: Source, opts: { force?: boolean } = {}): RefreshResult {
      // force (owner IP): no minimum age.
      const minAge = opts.force ? -1 : minAgeDefault
      const info = o.locale(key)
      if (!info) return 'unknown'
      const { locale, slug } = splitLocaleKey(key)
      const base = `${LOCALE_BASE}${locale}/${slug}/`
      const [kind, type, order] = source.split(':') as [string, ProjectType | undefined, Order | undefined]
      // `requests:feed` (the page's automatic refresh): the request list only, no plugin counts.
      if (kind === 'requests' && info.wpLocale && (!type || (type as string) === 'feed')) {
        if (o.make.gate.paused()) return 'paused'
        const id = `requests:${info.wpLocale}`
        if (!old(id, minAge)) return 'fresh'
        return mk.add(requestsTask({ ...info, wpLocale: info.wpLocale }, !type)) ? 'queued' : 'busy'
      }
      if (!type || !TYPES.includes(type)) return 'unknown'
      if (o.translate.gate.paused()) return 'paused'
      if (kind === 'waiting' && order && order in ORDERS) {
        const id = `waiting:${key}:${type}:${order}`
        if (!old(id, minAge)) return 'fresh'
        const url = `${base}wp-${type}/?filter=${ORDERS[order]}`
        const parse = (html: string) => {
          const cards = parseCards(html)
          saveOk(`pages:${id}`, parsePageCount(html))
          saveOk(`loaded:${id}`, 1)
          return cards
        }
        return tr.add(pageTask(id, url, parse, order === 'most' ? () => nextWaitingPage(id, url, 2) : undefined)) ? 'queued' : 'busy'
      }
      if (kind === 'stats' && !order) {
        const id = `stats:${key}:${type}`
        if (!old(id, minAge)) return 'fresh'
        return tr.add(pageTask(id, `${base}stats/${type}/`, parseStats, (rows) => snapshot(key, type, rows))) ? 'queued' : 'busy'
      }
      return 'unknown'
    },

    /**
     * "Refresh locale data" button and the night run: queue every panel of one locale (each one
     * unless younger than minAge). 'queued' if any panel was queued.
     */
    refreshLocale(key: string, opts: { force?: boolean } = {}): RefreshResult {
      if (!o.locale(key)) return 'unknown'
      const results = ALL_SOURCES.map((s) => this.refresh(key, s, opts))
      return results.includes('queued') ? 'queued' : results.includes('busy') ? 'busy' : results.includes('paused') ? 'paused' : 'fresh'
    },

    /** Night run: both hosts are not paused, and the budget has room for one locale and the people reserve. */
    nightRoom(): boolean {
      if (o.translate.gate.paused() || o.make.gate.paused()) return false
      return o.translate.gate.spentLastHour() + LOCALE_COST + PEOPLE_RESERVE <= BUDGET_PER_HOUR
    },

    view(key: string): ExtrasView | null {
      const info = o.locale(key)
      if (!info) return null
      const { locale, slug } = splitLocaleKey(key)
      const counts = (r: Request): RequestCounts[] => {
        const p = r.projects[0]
        if (!p) return []
        if (countsFrom === 'page' && p.type === 'plugins') {
          const rows = entry(pageId(key, p.slug))?.data as SubProjectRow[] | null | undefined
          return parts(p.type, p.slug).flatMap(({ label, path }) => {
            const s = rows?.find((x) => x.sub === path.split('/').pop())
            return s ? [{ label, percent: s.percent, waiting: s.waiting, fuzzy: s.fuzzy, untranslated: s.untranslated, link: links(path, { locale, slug }).set }] : []
          })
        }
        return parts(p.type, p.slug).flatMap(({ label, path }) => {
          const sets = entry(`project:${path}`)?.data as SetStats[] | null | undefined
          const s = sets?.find((x) => x.locale === locale && x.slug === slug)
          return s ? [{ label, percent: s.percent, waiting: s.waiting, fuzzy: s.fuzzy, untranslated: s.untranslated, link: links(path, s).set }] : []
        })
      }
      const waitingPanel = (type: ProjectType, order: Order) => {
        const id = `waiting:${key}:${type}:${order}`
        // listPending: page 1 (the list the person sees first); pending: also the later pages.
        return { ...panel<Card[]>(id, EXTRAS_MAX_AGE.waiting, tr.busy(id)), listPending: tr.has(id), pages: (entry(`pages:${id}`)?.data as number | undefined) ?? null, loaded: (entry(`loaded:${id}`)?.data as number | undefined) ?? null }
      }
      const waiting = (type: ProjectType) => ({ most: waitingPanel(type, 'most'), oldest: waitingPanel(type, 'oldest') })
      const reqId = `requests:${info.wpLocale}`
      return {
        requests: info.wpLocale
          ? { ...panel<Request[], RequestView[]>(reqId, EXTRAS_MAX_AGE.requests, mk.has(reqId) || tr.busy('project:') || tr.busy(`projpage:${key}:`), (rs) => rs.map((r) => ({ ...r, counts: counts(r) }))), listPending: mk.has(reqId), more: entry(`more:${reqId}`)?.data === true }
          : null,
        waiting: { plugins: waiting('plugins'), themes: waiting('themes') },
        top: { plugins: top(key, 'plugins'), themes: top(key, 'themes') },
        pausedUntil: o.translate.gate.pausedUntil() ?? o.make.gate.pausedUntil(),
        minAgeMs: minAgeDefault,
        queue: queuePlace(key),
      }
    },

    /** The stored Top 500 list of a locale, in full (TM proposals). Reads the store only. */
    topRows(key: string, type: ProjectType): { rows: StatRow[] | null; fetchedAt: number | null; pending: boolean } {
      const id = `stats:${key}:${type}`
      const e = entry(id)
      return { rows: (e?.data as StatRow[] | null | undefined) ?? null, fetchedAt: e?.fetchedAt ?? null, pending: tr.has(id) }
    },

    async idle(): Promise<void> {
      await Promise.all([mk.idle(), tr.idle()])
      await Promise.all([mk.idle(), tr.idle()])
    },
  }
}

export type Extras = ReturnType<typeof createExtras>

/** Strings to translate before a project reaches 90 % (the language pack line). */
const toNinety = (r: StatRow) => Math.ceil(0.9 * (r.translated + r.untranslated + r.fuzzy)) - r.translated

/**
 * The next projects to work on: below 90 % first, by fewest strings to reach 90 % (a new
 * language pack); then 90-99 %, by fewest untranslated strings (to 100 %).
 */
export function nextUp(rows: StatRow[], n: number): StatRow[] {
  const below = rows.filter((r) => r.percent < 90).sort((a, b) => toNinety(a) - toNinety(b) || b.installs - a.installs)
  const pack = rows.filter((r) => r.percent >= 90 && r.percent < 100).sort((a, b) => a.untranslated - b.untranslated || b.installs - a.installs)
  return [...below, ...pack].slice(0, n)
}
