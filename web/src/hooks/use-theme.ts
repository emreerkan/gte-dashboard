import { useCallback, useEffect, useState } from 'react'
import { isDark, parseTheme, THEME_KEY, type Theme } from '@/lib/theme'

const media = () => window.matchMedia('(prefers-color-scheme: dark)')

function read(): Theme {
  try { return parseTheme(localStorage.getItem(THEME_KEY)) } catch { return 'system' }
}

function apply(theme: Theme): void {
  const dark = isDark(theme, media().matches)
  document.documentElement.classList.toggle('dark', dark)
  // Native controls and scroll bars follow too.
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
}

/** Light, dark or system. The choice is saved; "system" follows OS changes while the page is open. */
export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(read)

  useEffect(() => {
    apply(theme)
    if (theme !== 'system') return
    const m = media()
    const onChange = () => apply('system')
    m.addEventListener('change', onChange)
    return () => m.removeEventListener('change', onChange)
  }, [theme])

  // Another tab changed the choice.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === THEME_KEY) setThemeState(read()) }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const setTheme = useCallback((t: Theme) => {
    try {
      if (t === 'system') localStorage.removeItem(THEME_KEY)
      else localStorage.setItem(THEME_KEY, t)
    } catch { /* not kept */ }
    setThemeState(t)
  }, [])

  return { theme, setTheme }
}
