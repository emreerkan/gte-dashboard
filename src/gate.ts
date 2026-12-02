import { PAUSE_MS } from './config.ts'

/**
 * Pause state for one upstream host. After a block (429, 403, …), 5xx after retries or a
 * network failure, nothing is sent to that host for max(PAUSE_MS, Retry-After). Every
 * queue that talks to the host shares one gate.
 */
export function createGate(o: { name: string; now?: () => number; log?: (m: string) => void }) {
  const now = o.now ?? Date.now
  const log = o.log ?? console.log
  let until: number | null = null
  return {
    paused: (): boolean => until !== null && now() < until,
    pausedUntil: (): number | null => (until !== null && now() < until ? until : null),
    pause(retryAfterMs?: number): void {
      until = now() + Math.max(PAUSE_MS, retryAfterMs ?? 0)
      log(`${o.name}: paused until ${new Date(until).toISOString()}`)
    },
  }
}

export type Gate = ReturnType<typeof createGate>

/** Statuses that mean "stop asking" for the whole client, not for one URL. */
export const BLOCKED = new Set([401, 403, 407, 429, 451])

/** True when a failed result must pause the host (not only mark one source as failed). */
export const mustPause = (r: { status?: number; breaker?: boolean }): boolean =>
  Boolean(r.breaker) || r.status === undefined || BLOCKED.has(r.status) || r.status >= 500
