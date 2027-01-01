import { useEffect, useSyncExternalStore } from 'react'
import { Moon, Sun } from 'lucide-react'
import { updatePrefs, useStudy } from './persistence'
import { Button } from './ui'

const system = matchMedia('(prefers-color-scheme: dark)')
const watchSystem = (changed: () => void) => {
  system.addEventListener('change', changed)
  return () => system.removeEventListener('change', changed)
}

function useDark() {
  const theme = useStudy(state => state.prefs.theme)
  const systemDark = useSyncExternalStore(watchSystem, () => system.matches)
  return theme === 'system' ? systemDark : theme === 'dark'
}

/** Applies the chosen theme to the page and to the browser's own bar. */
export function useTheme() {
  const dark = useDark()
  useEffect(() => {
    const root = document.documentElement
    // Without this, buttons fade to the new colors after the page has already changed.
    root.dataset.switching = ''
    root.dataset.theme = dark ? 'dark' : 'light'
    void getComputedStyle(root).color
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => { delete root.dataset.switching }))
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#161616' : '#f6f7f3')
    return () => cancelAnimationFrame(frame)
  }, [dark])
}

export function ThemeToggle() {
  const dark = useDark()
  const label = dark ? 'Switch to light theme' : 'Switch to dark theme'
  return <Button className="theme-toggle" size="icon" variant="quiet" aria-label={label} title={label} onClick={() => void updatePrefs({ theme: dark ? 'light' : 'dark' })}>{dark ? <Sun size={18} /> : <Moon size={18} />}</Button>
}
