import { describe, expect, it } from 'vitest'
import { ErrorBoundary } from '../../components/ErrorBoundary'
import { isChunkLoadError } from '../errors'

describe('ErrorBoundary', () => {
  it('guarda el error y lo olvida al cambiar de sección', () => {
    const err = new Error('dato raro')
    expect(ErrorBoundary.getDerivedStateFromError(err)).toEqual({ error: err })
    // misma sección: el aviso sigue
    expect(ErrorBoundary.getDerivedStateFromProps({ resetKey: 'wiki' }, { error: err, key: 'wiki' })).toBeNull()
    // otra sección: se vuelve a intentar
    expect(ErrorBoundary.getDerivedStateFromProps({ resetKey: 'explorar' }, { error: err, key: 'wiki' })).toEqual({ error: null, key: 'explorar' })
  })
})

describe('isChunkLoadError', () => {
  it('reconoce cuando no se pudo bajar una sección, en cada navegador', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/WikiView-abc.js'))).toBe(true)
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module: https://x/assets/WikiView-abc.js'))).toBe(true)
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'name')"))).toBe(false)
  })
})
