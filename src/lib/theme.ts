// Tema claro u oscuro. La paleta vive en index.css (:root[data-theme='light']); acá solo se decide
// cuál va y se marca en <html>. index.html repite esta misma decisión antes de cargar React para
// que no haya un destello del tema equivocado.

export type ThemePref = 'sistema' | 'claro' | 'oscuro'
export type Theme = 'light' | 'dark'

export function resolveTheme(pref: ThemePref | undefined, systemPrefersLight: boolean): Theme {
  if (pref === 'claro') return 'light'
  if (pref === 'oscuro') return 'dark'
  return systemPrefersLight ? 'light' : 'dark'
}

const BROWSER_BAR: Record<Theme, string> = { dark: '#070b1a', light: '#f1f5f9' }

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BROWSER_BAR[theme])
}

/** Un color de acento usado como texto: en el tema claro se oscurece para que se lea sobre blanco. */
export function accentText(color: string): string {
  return `color-mix(in oklab, ${color}, black var(--oscurecer, 0%))`
}
