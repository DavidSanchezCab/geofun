// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from '../ErrorBoundary'

vi.mock('../../lib/geo', () => ({ loadCountries: () => Promise.resolve({}) }))
vi.mock('../../lib/sound', () => ({ play: () => {} }))

afterEach(cleanup)

function Rompe({ error }: { error: Error }): never {
  throw error
}

describe('ErrorBoundary dibujado', () => {
  it('un dato raro muestra el aviso y deja probar de nuevo, sin pantalla en blanco', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { rerender } = render(
      <ErrorBoundary resetKey="wiki">
        <Rompe error={new TypeError("Cannot read properties of undefined (reading 'name')")} />
      </ErrorBoundary>,
    )
    expect(screen.getByRole('alert').textContent).toContain('Algo se rompió en esta pantalla')
    expect(screen.getByText('Probar de nuevo')).toBeTruthy()
    // al cambiar de sección vuelve a dibujar lo nuevo
    rerender(
      <ErrorBoundary resetKey="explorar">
        <p>el mapa</p>
      </ErrorBoundary>,
    )
    expect(screen.getByText('el mapa')).toBeTruthy()
  })

  it('si no se pudo bajar la sección, ofrece recargar', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <ErrorBoundary resetKey="wiki">
        <Rompe error={new TypeError('Failed to fetch dynamically imported module: /assets/WikiView-x.js')} />
      </ErrorBoundary>,
    )
    expect(screen.getByText('No pude abrir esta sección')).toBeTruthy()
    expect(screen.getByText('Recargar')).toBeTruthy()
    expect(screen.queryByText('Probar de nuevo')).toBeNull()
  })
})

describe('Bienvenida dibujada', () => {
  it('aparece la primera vez, y no tapa un país que ya se abrió', async () => {
    localStorage.clear()
    vi.resetModules()
    const { useStore } = await import('../../store')
    const { Welcome } = await import('../Welcome')
    useStore.setState({ view: 'explorar', mapReady: true, welcome: true, panel: null })
    render(<Welcome />)
    expect(await screen.findByRole('dialog')).toBeTruthy()
    fireEvent.click(screen.getByText('¡Vamos!'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(localStorage.getItem('geofun-bienvenida')).toBe('1')

    // otra visita "nueva": abrir un país mientras carga la descarta
    cleanup()
    localStorage.clear()
    useStore.setState({ welcome: true, mapReady: false, panel: null })
    render(<Welcome />)
    act(() => useStore.getState().openPanel({ kind: 'country', id: 'ARG' }))
    act(() => useStore.setState({ mapReady: true }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
