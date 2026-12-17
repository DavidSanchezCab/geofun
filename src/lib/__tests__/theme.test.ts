import { describe, expect, it } from 'vitest'
import { accentText, resolveTheme } from '../theme'

describe('resolveTheme', () => {
  it('respeta la elección explícita', () => {
    expect(resolveTheme('claro', false)).toBe('light')
    expect(resolveTheme('oscuro', true)).toBe('dark')
  })
  it('"sistema" sigue la preferencia del sistema', () => {
    expect(resolveTheme('sistema', true)).toBe('light')
    expect(resolveTheme('sistema', false)).toBe('dark')
  })
  it('ajustes viejos sin tema siguen al sistema', () => {
    expect(resolveTheme(undefined, true)).toBe('light')
    expect(resolveTheme(undefined, false)).toBe('dark')
  })
})

describe('accentText', () => {
  it('mezcla el acento con negro según la variable del tema', () => {
    expect(accentText('#fbbf24')).toBe('color-mix(in oklab, #fbbf24, black var(--oscurecer, 0%))')
  })
})
