import { API_BASE, MAX_AGE_MS, MIN_AGE_MS, PAUSE_MS } from './config.ts'
import type { HttpResult } from './client.ts'
import type { Project } from './projects.ts'
import { parseAnswer } from './sets.ts'
import type { Store } from './store.ts'

export type RefresherOptions = {
  get: (url: string) => Promise<HttpResult>
  store: Store
  projects: () => Project[]
  now?: () => number
  log?: (m: string) => void
}

/**
 * Refreshes projects on demand through one serial queue. Whatever the page
 * traffic, only one run exists, a path is queued at most once, and after an
 * upstream failure (429, 5xx, network) nothing is fetched until the pause ends.
 */
export function createRefresher(o: RefresherOptions) {
  const now = o.now ?? Date.now
  const log = o.log ?? console.log
  const queue: string[] = []
  let current: string | null = null
  let running: Promise<void> | null = null
  let pausedUntil: number | null = null

  const paused = () => pausedUntil !== null && now() < pausedUntil
  const fetchedAt = (path: string) => o.store.get(path)?.fetchedAt ?? null
  const olderThan = (path: string, ms: number) => {
    const at = fetchedAt(path)
    return at === null || now() - at > ms
  }
  const isQueued = (path: string) => path === current || queue.includes(path)

  function enqueueStale(minAgeMs: number): void {
    if (paused()) return
    const stale = o.projects()
      .map((p) => p.path)
      .filter((p) => !isQueued(p) && olderThan(p, minAgeMs))
      .sort((a, b) => (fetchedAt(a) ?? -Infinity) - (fetchedAt(b) ?? -Infinity))
    if (stale.length === 0) return
    queue.push(...stale)
    start()
  }

  function start(): void {
    running ??= loop()
  }

  function pause(retryAfterMs: number | undefined): void {
    pausedUntil = now() + Math.max(PAUSE_MS, retryAfterMs ?? 0)
    queue.length = 0
    log(`refresh: paused until ${new Date(pausedUntil).toISOString()}`)
  }

  async function fetchOne(path: string): Promise<boolean> {
    const r = await o.get(`${API_BASE}${path}/?_=${now()}`)
    if (r.ok) {
      try {
        o.store.saveOk(path, parseAnswer(r.body), now())
      } catch (err) {
        log(`refresh: ${path}: ${(err as Error).message}`)
        o.store.saveError(path, 'bad answer', now())
      }
      return true
    }
    log(`refresh: ${path}: ${r.error}`)
    if (r.breaker || r.status === undefined || r.status === 429 || r.status >= 500) {
      o.store.saveError(path, r.error, now())
      pause(r.retryAfterMs)
      return false
    }
    o.store.saveError(path, `HTTP ${r.status}`, now())
    return true
  }

  async function loop(): Promise<void> {
    // Start on the next microtask, so refreshOne() calls in the same tick go first.
    await Promise.resolve()
    const started = now()
    let count = 0
    try {
      while (queue.length > 0 && !paused()) {
        current = queue.shift()!
        count++
        if (!(await fetchOne(current))) break
        current = null
      }
    } catch (err) {
      log(`refresh: run failed: ${(err as Error).message}`)
    } finally {
      current = null
      running = null
      log(`refresh: run done, ${count} project(s) in ${Math.round((now() - started) / 1000)} s`)
    }
  }

  return {
    /** A page was opened: refresh projects older than MAX_AGE. */
    onPageView(): void {
      enqueueStale(MAX_AGE_MS)
    },
    /** Header refresh button: refresh projects older than MIN_AGE. */
    refreshAll(): void {
      enqueueStale(MIN_AGE_MS)
    },
    /** Row refresh button: put one project at the front if older than MIN_AGE. */
    refreshOne(path: string): boolean {
      if (paused() || !o.projects().some((p) => p.path === path) || !olderThan(path, MIN_AGE_MS)) return false
      if (path === current) return true
      const i = queue.indexOf(path)
      if (i !== -1) queue.splice(i, 1)
      queue.unshift(path)
      start()
      return true
    },
    state(): { running: boolean; queued: number; pausedUntil: number | null } {
      return { running: running !== null, queued: queue.length, pausedUntil: paused() ? pausedUntil : null }
    },
    async idle(): Promise<void> {
      while (running) await running
    },
  }
}

export type Refresher = ReturnType<typeof createRefresher>
