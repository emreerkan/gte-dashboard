import { ATTEMPTS, BACKOFF_MS, GAP_MS, MAX_NETWORK_FAILURES, RETRY_AFTER_CAP_MS, TIMEOUT_MS, USER_AGENT } from './config.ts'

export type HttpResult =
  | { ok: true; status: number; body: string }
  | { ok: false; status?: number; error: string; retryAfterMs?: number; breaker?: boolean }

export type ClientDeps = { fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; now?: () => number }
export type Client = { get(url: string): Promise<HttpResult> }

function parseRetryAfter(value: string | null, nowMs: number, cap = RETRY_AFTER_CAP_MS): number | undefined {
  if (value === null) return undefined
  const v = value.trim()
  let ms: number
  if (/^\d+$/.test(v)) ms = Number(v) * 1000
  else {
    const at = Date.parse(v)
    if (Number.isNaN(at)) return undefined
    ms = Math.max(0, at - nowMs)
  }
  return Math.min(ms, cap)
}

/**
 * Polite client for translate.wordpress.org (adapted from polyglots-data's
 * wporg client). Requests never overlap: each get() waits for the previous
 * one and keeps GAP_MS between the end of one request and the start of the
 * next. 5xx is retried with backoff (honoring Retry-After, capped). 429 is
 * not retried: it returns at once with the full Retry-After, and the caller
 * pauses all requests at least that long. After MAX_NETWORK_FAILURES
 * consecutive network failures every call fails fast (breaker).
 */
export type ClientOptions = {
  gapMs?: number
  name?: string
  /** End of the last request before a restart: the gap counts from it. */
  lastRequestAt?: number | null
  /** Called with the end time of every request (to save it). */
  onRequestEnd?: (at: number) => void
  userAgent?: string
}

export function createClient(deps: ClientDeps = {}, opts: ClientOptions = {}): Client {
  const gapMs = Math.max(GAP_MS, opts.gapMs ?? GAP_MS)
  const name = opts.name ?? 'translate.wordpress.org'
  const ua = opts.userAgent ?? USER_AGENT
  const doFetch = deps.fetch ?? ((input: string, init?: RequestInit) => globalThis.fetch(input, init))
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const now = deps.now ?? Date.now
  let lastEnd = opts.lastRequestAt ?? Number.NEGATIVE_INFINITY
  const ended = () => {
    lastEnd = now()
    opts.onRequestEnd?.(lastEnd)
  }
  let networkFailures = 0
  let queue: Promise<unknown> = Promise.resolve()

  async function attempt(url: string): Promise<HttpResult> {
    let last: HttpResult = { ok: false, error: 'not attempted' }
    for (let i = 0; i < ATTEMPTS; i++) {
      if (networkFailures >= MAX_NETWORK_FAILURES) {
        // Report once, then reset: the caller pauses before the next call.
        networkFailures = 0
        return { ok: false, error: `${name} unreachable; stopped after ${MAX_NETWORK_FAILURES} network failures`, breaker: true }
      }
      const wait = lastEnd + gapMs - now()
      if (wait > 0) await sleep(wait)
      let retryAfter: number | undefined
      try {
        const res = await doFetch(url, { headers: { 'User-Agent': ua }, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) })
        networkFailures = 0
        const body = await res.text()
        ended()
        if (res.status >= 200 && res.status < 300) return { ok: true, status: res.status, body }
        if (res.status === 429) {
          const retryAfterMs = parseRetryAfter(res.headers.get('retry-after'), now(), Infinity)
          const detail = retryAfterMs === undefined ? 'no Retry-After' : `Retry-After ${Math.round(retryAfterMs / 1000)} s`
          return { ok: false, status: 429, error: `HTTP 429 (${detail})`, retryAfterMs }
        }
        if (res.status < 500) return { ok: false, status: res.status, error: `HTTP ${res.status}` }
        retryAfter = parseRetryAfter(res.headers.get('retry-after'), now())
        last = { ok: false, status: res.status, error: `HTTP ${res.status} after ${ATTEMPTS} attempts`, retryAfterMs: retryAfter }
      } catch (err) {
        ended()
        networkFailures++
        last = { ok: false, error: `${err instanceof Error ? err.message : String(err)} after ${ATTEMPTS} attempts` }
      }
      if (i < ATTEMPTS - 1) await sleep(retryAfter ?? BACKOFF_MS[Math.min(i, BACKOFF_MS.length - 1)])
    }
    return last
  }

  return {
    get(url) {
      const run = queue.then(() => attempt(url))
      queue = run.catch(() => undefined)
      return run
    },
  }
}
