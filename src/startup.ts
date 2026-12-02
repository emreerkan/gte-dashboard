export type Pending = { paths: string[]; bust: string[] }
type StateLike = { get(key: string): unknown; set(key: string, value: unknown): void }

/**
 * Settles the saved state at startup and returns the refresh run to resume, if any.
 *
 * Normal start: a run saved at shutdown resumes once (after a crash it must not start again).
 * Read-only start: the saved run is dropped and the night run time is forgotten. When read-only
 * mode is switched off later, the first normal start then has nothing to resume and no missed
 * night run to catch up: it sends no request until a button press or the next scheduled night.
 */
export function settleStartup(state: StateLike, readOnly: boolean): Pending | null {
  const saved = state.get('refresh:pending') as Partial<Pending> | undefined
  state.set('refresh:pending', { paths: [], bust: [] })
  if (readOnly) {
    state.set('nightly:lastRun', null)
    return null
  }
  return saved && Array.isArray(saved.paths) && Array.isArray(saved.bust) ? { paths: saved.paths, bust: saved.bust } : null
}
