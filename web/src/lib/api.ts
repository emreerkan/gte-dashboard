import type { Extras, LocaleInfo, Status } from './types.ts'

// All URLs are relative: the page is served under BASE_PATH (e.g. /gte-dashboard/).
export type Source = 'requests' | 'requests:feed' | `waiting:${'plugins' | 'themes'}:${'most' | 'oldest'}` | `stats:${'plugins' | 'themes'}`

async function getJson<T>(url: string): Promise<{ status: number; body: T | null }> {
  const res = await fetch(url)
  return { status: res.status, body: res.ok ? ((await res.json()) as T) : null }
}

export const api = {
  locales: () => getJson<LocaleInfo[]>('api/locales'),
  status: (key: string) => getJson<Status>(`api/status?locale=${encodeURIComponent(key)}`),
  extras: (key: string) => getJson<Extras>(`api/extras?locale=${encodeURIComponent(key)}`),
  /** A person used the page: the server refreshes old core data (all locales). */
  view: () => fetch('api/view', { method: 'POST' }),
  refreshAll: () => fetch('api/refresh', { method: 'POST' }),
  refreshProject: (path: string) => fetch(`api/refresh?path=${encodeURIComponent(path)}`, { method: 'POST' }),
  /** Every locale panel in one press. */
  refreshLocale: (key: string) => fetch(`api/extras/refresh?locale=${encodeURIComponent(key)}&source=all`, { method: 'POST' }),
  refreshPanel: (key: string, source: Source) =>
    fetch(`api/extras/refresh?locale=${encodeURIComponent(key)}&source=${encodeURIComponent(source)}`, { method: 'POST' }),
}
