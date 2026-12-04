/**
 * Row refresh buttons, per client IP. A series has at most ROW_MAX presses; press n waits
 * ROW_WAITS_MS[n] after the press before it (0, 10, 20, 30, 40 s: 1:40 for five). After the
 * fifth, the buttons close for ROW_WAITS_MS[ROW_MAX] (50 s); 50 s without a press also ends a
 * series, so the next press waits 0 s again. Apart from that, at most ROW_MAX of the IP's
 * projects may wait or run in the refresh queue at the same time.
 */
export const ROW_MAX = 5
export const ROW_WAITS_MS = [0, 10_000, 20_000, 30_000, 40_000, 50_000]

export type RowLimit = { used: number; max: number; nextAt: number | null; pending: number }

export function createRowLimiter(o: { now?: () => number; pending: () => string[] }) {
  const now = o.now ?? Date.now
  /** Per IP: the press times of the current series and every path it pressed (for `pending`). */
  const series = new Map<string, { presses: number[]; paths: Set<string> }>()
  const end = ROW_WAITS_MS[ROW_MAX]

  function get(ip: string) {
    const s = series.get(ip)
    if (!s) return null
    const queued = new Set(o.pending())
    for (const p of s.paths) if (!queued.has(p)) s.paths.delete(p)
    // The series ended: drop its presses; keep the IP only while it still has queued paths.
    if (s.presses.length > 0 && now() >= s.presses[s.presses.length - 1] + end) s.presses = []
    if (s.presses.length === 0 && s.paths.size === 0) {
      series.delete(ip)
      return null
    }
    return s
  }

  function state(ip: string): RowLimit {
    const s = get(ip)
    if (!s) return { used: 0, max: ROW_MAX, nextAt: null, pending: 0 }
    const n = s.presses.length
    const nextAt = n === 0 ? null : s.presses[n - 1] + ROW_WAITS_MS[n]
    return { used: n, max: ROW_MAX, nextAt: nextAt !== null && nextAt > now() ? nextAt : null, pending: s.paths.size }
  }

  return {
    state,
    allowed(ip: string): boolean {
      const st = state(ip)
      return st.used < ROW_MAX && st.nextAt === null && st.pending < ROW_MAX
    },
    /** A press that queued `path`. */
    press(ip: string, path: string): void {
      const s = get(ip) ?? { presses: [], paths: new Set<string>() }
      s.presses.push(now())
      s.paths.add(path)
      series.set(ip, s)
    },
  }
}

export type RowLimiter = ReturnType<typeof createRowLimiter>
