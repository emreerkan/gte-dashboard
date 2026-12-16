import type { Extras, LocaleInfo, Me, Status, TmData } from './types.ts'
import type { ServerVersion } from './version.ts'

// All URLs are relative: the page is served under BASE_PATH (e.g. /gte-dashboard/).
export type Source = 'requests' | 'requests:feed' | `waiting:${'plugins' | 'themes'}:${'most' | 'oldest'}` | `stats:${'plugins' | 'themes'}`

/** Developer mode (owner IPs only, the header toggle): the server skips the limits only for an owner IP that sends this header. Off: the owner sees what everybody sees. */
const DEV_KEY = 'gte-dashboard:dev'
export function devMode(): boolean {
  try { return localStorage.getItem(DEV_KEY) !== null } catch { return false }
}
export function setDevMode(on: boolean): void {
  try { if (on) localStorage.setItem(DEV_KEY, '1'); else localStorage.removeItem(DEV_KEY) } catch { /* not kept */ }
}
const devHeaders = (): Record<string, string> => (devMode() ? { 'x-gte-dashboard-dev': '1' } : {})
const send = (url: string, init: RequestInit = {}) => fetch(url, { ...init, headers: { ...devHeaders(), ...init.headers } })

async function getJson<T>(url: string): Promise<{ status: number; body: T | null }> {
  const res = await send(url)
  return { status: res.status, body: res.ok ? ((await res.json()) as T) : null }
}

export const api = {
  /** ownerIp: show the Developer mode toggle; dev: the server accepted dev mode for this request. */
  me: () => getJson<Me>('api/me'),
  version: () => getJson<ServerVersion>('api/version'),
  locales: () => getJson<LocaleInfo[]>('api/locales'),
  status: (key: string) => getJson<Status>(`api/status?locale=${encodeURIComponent(key)}`),
  extras: (key: string) => getJson<Extras>(`api/extras?locale=${encodeURIComponent(key)}`),
  /** A person used the page: the server refreshes old core data (all locales). */
  view: () => send('api/view', { method: 'POST' }),
  refreshAll: () => send('api/refresh', { method: 'POST' }),
  refreshProject: (path: string) => send(`api/refresh?path=${encodeURIComponent(path)}`, { method: 'POST' }),
  /** Every locale panel in one press. */
  refreshLocale: (key: string) => send(`api/extras/refresh?locale=${encodeURIComponent(key)}&source=all`, { method: 'POST' }),
  /** TM proposals: the Top 500 rows of the locale with their TM paths. */
  tm: (key: string) => getJson<TmData>(`api/tm?locale=${encodeURIComponent(key)}`),
  /** Sends a TM proposal; the answer is `{ ok: true }` or `{ error }`. */
  sendTm: async (body: unknown): Promise<{ ok: boolean; error: string | null }> => {
    try {
      const res = await send('api/tm', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const j = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null
      return res.ok && j?.ok ? { ok: true, error: null } : { ok: false, error: j?.error ?? `The list was not sent (HTTP ${res.status}). Try again later.` }
    } catch {
      return { ok: false, error: 'The list was not sent: no connection. Try again later.' }
    }
  },
  refreshPanel: (key: string, source: Source) =>
    send(`api/extras/refresh?locale=${encodeURIComponent(key)}&source=${encodeURIComponent(source)}`, { method: 'POST' }),
}
