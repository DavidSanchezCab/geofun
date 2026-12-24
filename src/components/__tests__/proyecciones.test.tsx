// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import ProjectionsView from '../../views/projections/ProjectionsView'

vi.mock('../../lib/sound', () => ({ play: vi.fn() }))
vi.mock('../../lib/projections', () => ({ projectionMeta: async () => new Map() }))
vi.mock('../../lib/cache', () => ({
  DAY: 1,
  cachedJson: async () => ({ type: 'FeatureCollection', features: [] }),
}))
vi.mock('../../lib/geo', () => ({
  NE: '',
  loadCountries: async () => ({ fc: { features: [] } }),
  homeCountry: async () => ({
    type: 'Feature',
    properties: { id: 'prueba', name: 'Isla' },
    geometry: { type: 'Polygon', coordinates: [[[-1, -1], [-1, 1], [1, 1], [1, -1], [-1, -1]]] },
  }),
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('Tamaño real detecta y arrastra el país según el tamaño visible del mapa', async () => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
  const ctx = {
    setTransform: vi.fn(), fillRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(),
    closePath: vi.fn(), stroke: vi.fn(), fill: vi.fn(), fillText: vi.fn(), isPointInPath: vi.fn(() => true),
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
  render(<ProjectionsView />)
  await act(async () => { fireEvent.click(screen.getByRole('tab', { name: /Tamaño real/ })) })

  // Mientras llega la primera medición, el dibujo de 800 × 440 se ve a la mitad.
  const mapa = screen.getByLabelText(/Mapa de Mercator/)
  mapa.setPointerCapture = vi.fn()
  vi.spyOn(mapa, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, 400, 220))
  fireEvent.pointerDown(mapa, { clientX: 210, clientY: 130 })
  expect(ctx.isPointInPath).toHaveBeenCalledWith(400, 220)
  fireEvent.pointerMove(mapa, { clientX: 240, clientY: 120 })
  // La etiqueta se dibuja cuatro píxeles debajo del centro.
  expect(ctx.fillText).toHaveBeenLastCalledWith('Isla', expect.closeTo(460), expect.closeTo(204))
})
