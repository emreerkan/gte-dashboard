/**
 * The night run: once a day, at a fixed UTC time, refresh all core data and every panel of
 * the locales whose people pressed a panel refresh button in the last 7 days. A page open
 * does not count, and the night run does not count either: a locale nobody works on drops out.
 * One run a day also gives the top 500 history one point a day, so "change since" is reliable.
 */

const MIN = 60_000
const DAY = 24 * 60 * MIN
/** A locale is active for this long after a person's panel refresh button press. */
export const ACTIVE_WINDOW_MS = 7 * DAY
/** How long the run waits between checks for a pause end or budget room. */
const WAIT_MS = 5 * MIN
/** Tries per locale: a 429 can cut a locale's queue; the next try fetches only what is left. */
const LOCALE_TRIES = 3
/** A run gives up what is left after this long, well before the next one. */
export const RUN_LIMIT_MS = 20 * 60 * MIN

export type UtcTime = { h: number; m: number }

/** 'HH:MM' (UTC); anything else (empty, 'off') turns the night run off. */
export function parseUtcTime(s: string | undefined): UtcTime | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s ?? '')
  return m ? { h: Number(m[1]), m: Number(m[2]) } : null
}

/** The latest scheduled time at or before `now`. */
export function lastSlot(now: number, at: UtcTime): number {
  const d = new Date(now)
  const today = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), at.h, at.m)
  return today <= now ? today : today - DAY
}

/** Locale keys with a button press inside the window, sorted. */
export function activeLocales(activity: Record<string, number>, now: number, windowMs = ACTIVE_WINDOW_MS): string[] {
  return Object.entries(activity)
    .filter(([, at]) => typeof at === 'number' && now - at <= windowMs)
    .map(([k]) => k)
    .sort()
}

export type NightDeps = {
  /** Queue every core project, cache bypassed. */
  refreshCore: () => void
  coreIdle: () => Promise<void>
  locales: () => string[]
  /** Queue every panel of one locale. */
  refreshPanels: (key: string) => void
  panelsIdle: () => Promise<void>
  /** translate.wordpress.org is not paused. */
  ready: () => boolean
  /** Not paused, and the hourly budget has room for one locale with room left for people. */
  hasRoom: () => boolean
  sleep: (ms: number) => Promise<void>
  now: () => number
  log: (m: string) => void
}

export async function runNight(d: NightDeps, deadline: number): Promise<{ locales: number; skipped: number }> {
  const waitFor = async (ok: () => boolean): Promise<boolean> => {
    while (!ok()) {
      if (d.now() >= deadline) return false
      await d.sleep(WAIT_MS)
    }
    return true
  }
  if (await waitFor(d.ready)) {
    d.refreshCore()
    await d.coreIdle()
  } else {
    d.log('nightly: still paused at the deadline; core data stays old')
  }
  const keys = d.locales()
  let done = 0
  outer: for (const key of keys) {
    for (let i = 0; i < LOCALE_TRIES; i++) {
      if (!(await waitFor(d.hasRoom))) break outer
      d.refreshPanels(key)
      await d.panelsIdle()
      // A pause (429, block, 5xx) drops the rest of the queue: try this locale again after it.
      if (d.ready()) { done++; continue outer }
    }
    d.log(`nightly: ${key} was cut ${LOCALE_TRIES} times; its old panels wait for the next run`)
  }
  return { locales: done, skipped: keys.length - done }
}

export type NightlyOptions = {
  at: UtcTime
  now?: () => number
  /** When the last run started; kept across restarts. */
  lastRun: { get: () => number | null; set: (at: number) => void }
  run: () => Promise<void>
  setTimer?: (fn: () => void, ms: number) => void
  log?: (m: string) => void
}

/**
 * Runs `run` at every slot. After a restart that missed a slot, it runs at once; the very first
 * start only records the time, so a new install does not fetch everything when it starts.
 */
export function createNightly(o: NightlyOptions) {
  const now = o.now ?? Date.now
  const log = o.log ?? console.log
  const setTimer = o.setTimer ?? ((fn, ms) => { setTimeout(fn, ms).unref() })

  function schedule(): void {
    // +1 s: a timer that fires a moment early must not schedule the same slot again.
    const next = lastSlot(now() + 1000, o.at) + DAY
    setTimer(() => void fire(), next - now())
  }

  async function fire(): Promise<void> {
    o.lastRun.set(now())
    try {
      await o.run()
    } catch (err) {
      log(`nightly: run failed: ${(err as Error).message}`)
    }
    schedule()
  }

  return {
    async start(): Promise<void> {
      const last = o.lastRun.get()
      if (last === null) {
        o.lastRun.set(now())
        schedule()
      } else if (last < lastSlot(now(), o.at)) {
        log('nightly: missed a run while stopped; running now')
        await fire()
      } else {
        schedule()
      }
    },
  }
}
