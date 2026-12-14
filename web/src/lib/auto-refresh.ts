// Auto refresh: a person's choice, kept in localStorage. On by default. When off, the page sends no
// refresh request by itself (old panels of the open view, core data on interaction); buttons still work.

export const AUTO_REFRESH_KEY = 'gte-dashboard:auto-refresh'

export function parseAutoRefresh(v: string | null | undefined): boolean {
  return v !== 'off'
}

/** The value to store: "off", or null to remove the key (on is the default). */
export function storeAutoRefresh(on: boolean): string | null {
  return on ? null : 'off'
}
