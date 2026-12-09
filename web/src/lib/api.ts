import type { Extras, LocaleInfo, Status } from './types.ts'

// All URLs are relative: the page is served under BASE_PATH (e.g. /gte-dashboard/).
export type Source = 'requests' | 'requests:feed' | `waiting:${'plugins' | 'themes'}:${'most' | 'oldest'}` | `stats:${'plugins' | 'themes'}`

/** Dev mode (owner): `localStorage.setItem('gte-dashboard:dev', '<key>')` sends the key in a header; the server skips the limits only for an owner IP with the right key. */
function devHeaders(): Record<string, string> {
  try {
    const key = localStorage.getItem('gte-dashboard:dev')
    return key ? { 'x-gte-dashboard-dev': key } : {}
  } catch {
    return {}
  }
}
const send = (url: string, init: RequestInit = {}) => fetch(url, { ...init, headers: { ...devHeaders(), ...init.headers } })

async function getJson<T>(url: string): Promise<{ status: number; body: T | null }> {
  const res = await send(url)
  return { status: res.status, body: res.ok ? ((await res.json()) as T) : null }
}

export const api = {
  locales: () => getJson<LocaleInfo[]>('api/locales'),
  status: (key: string) => getJson<Status>(`api/status?locale=${encodeURIComponent(key)}`),
  extras: (key: string) => getJson<Extras>(`api/extras?locale=${encodeURIComponent(key)}`),
  /** A person used the page: the server refreshes old core data (all locales). */
  view: () => send('api/view', { method: 'POST' }),
  refreshAll: () => send('api/refresh', { method: 'POST' }),
  refreshProject: (path: string) => send(`api/refresh?path=${encodeURIComponent(path)}`, { method: 'POST' }),
  /** Every locale panel in one press. */
  refreshLocale: (key: string) => send(`api/extras/refresh?locale=${encodeURIComponent(key)}&source=all`, { method: 'POST' }),
  refreshPanel: (key: string, source: Source) =>
    send(`api/extras/refresh?locale=${encodeURIComponent(key)}&source=${encodeURIComponent(source)}`, { method: 'POST' }),
}
