// New-release notice: the page compares its own build with the one the server serves now.

/** What GET /api/version answers. */
export type ServerVersion = { version: string | null; build: string | null }
export type Release = { version: string; bumped: boolean }

/** Ask again at least this often while the tab stays open. */
export const VERSION_CHECK_MS = 10 * 60_000
/** Focus and visibility events can come in bursts: at most one check per minute. */
const MIN_GAP_MS = 60_000

/** The content-hashed entry script of the running page (`index-<hash>.js`); null in the Vite dev server. */
export function pageBuild(scriptSrcs: string[]): string | null {
  for (const src of scriptSrcs) {
    const m = src.match(/\/assets\/(index-[\w-]+\.js)$/)
    if (m) return m[1]
  }
  return null
}

/**
 * A different build on the server means a deploy since this page loaded, also without a
 * version bump. `bumped` says whether the version number changed (then the changelog has news).
 */
export function newRelease(ownBuild: string | null, ownVersion: string, server: ServerVersion): Release | null {
  if (!ownBuild || !server.build || server.build === ownBuild) return null
  const version = server.version ?? ownVersion
  return { version, bumped: version !== ownVersion }
}

export function checkDue(lastCheck: number, now: number): boolean {
  return now - lastCheck >= MIN_GAP_MS
}
