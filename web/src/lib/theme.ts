// Colour theme: a person's choice, kept in localStorage. public/theme.js applies it before
// the first paint (same key, same rules), so a dark choice never flashes light.

export type Theme = 'light' | 'dark' | 'system'
export const THEME_KEY = 'gte-dashboard:theme'

export function parseTheme(v: string | null | undefined): Theme {
  return v === 'light' || v === 'dark' ? v : 'system'
}

export function isDark(theme: Theme, systemDark: boolean): boolean {
  return theme === 'system' ? systemDark : theme === 'dark'
}
