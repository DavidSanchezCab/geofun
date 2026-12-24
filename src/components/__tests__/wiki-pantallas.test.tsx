// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as wiki from '../../lib/wiki'
import { useStore } from '../../store'
import { WikiCard } from '../ui'
import { FeaturePanel } from '../../views/explore/FeaturePanel'
import WikiView from '../../views/wiki/WikiView'

vi.mock('../../lib/sound', () => ({ play: () => {} }))
vi.mock('../../map/core', () => ({ flyTo: () => {}, pulseAt: () => {}, setPins: () => {} }))
vi.mock('../../lib/curiosities', () => ({ randomCuriosity: async () => null }))
vi.mock('../../lib/geo', () => ({ loadCountries: async () => ({}), homeCountry: async () => null, countryAt: () => null, fmtCoord: () => '' }))
vi.mock('../../lib/wikidata', () => ({ entityFacts: async () => null }))
vi.mock('../../lib/landforms', () => ({ itemTypes: async () => [], conceptForTypes: async () => null, conceptQids: async () => new Map() }))
vi.mock('../../lib/wiki', async (original) => ({
  ...(await original<typeof wiki>()),
  summary: vi.fn(),
  intro: vi.fn(),
  sections: vi.fn(),
  sectionParagraphs: vi.fn(),
  geosearch: vi.fn(),
  onThisDay: vi.fn(),
  searchTitles: vi.fn(),
  searchFullText: vi.fn(),
}))

const w = vi.mocked(wiki)
const offline = () => Promise.reject(new TypeError('Failed to fetch'))
const NO_CONNECTION = /No pude conectarme a Wikipedia/

beforeEach(() => {
  Element.prototype.scrollTo = () => {}
  w.summary.mockImplementation(async (title) => ({ title, extract: `Resumen de ${title}` }))
  w.intro.mockImplementation(async (title) => `Texto de ${title}`)
  w.sections.mockImplementation(async (title) => [{ index: '1', line: `Historia de ${title}`, level: '2', number: '1' }])
  w.sectionParagraphs.mockImplementation(async (title) => [`Párrafo de ${title}`])
  w.geosearch.mockResolvedValue([])
  w.onThisDay.mockResolvedValue([])
  w.searchTitles.mockResolvedValue([])
  w.searchFullText.mockResolvedValue([])
})
afterEach(cleanup)

const open = (param: string | null) => useStore.setState({ view: 'wiki', param })

describe('artículo de la wiki', () => {
  it('al pasar a otro no queda nada del anterior, aunque lo nuevo tarde', async () => {
    open('Tíber')
    render(<WikiView />)
    await screen.findByText('Texto de Tíber')
    fireEvent.click(await screen.findByText('Historia de Tíber'))
    await screen.findByText('Párrafo de Tíber')

    let arrive!: (text: string) => void
    w.intro.mockImplementation(() => new Promise((r) => (arrive = r)))
    act(() => open('Cabo de Hornos'))
    await screen.findByText('Historia de Cabo de Hornos')
    expect(screen.queryByText(/Tíber/)).toBeNull()
    expect(screen.queryByText('Párrafo de Cabo de Hornos')).toBeNull() // la sección no queda abierta
    expect(screen.getByText('Resumen de Cabo de Hornos')).toBeTruthy()
    await act(async () => arrive('Texto de Cabo de Hornos'))
    expect(screen.getByText('Texto de Cabo de Hornos')).toBeTruthy()
  })

  it('sin red lo dice y «Reintentar» lo abre; si no existe, dice eso', async () => {
    w.summary.mockImplementationOnce(offline)
    open('Uzbekistán')
    render(<WikiView />)
    await screen.findByText(NO_CONNECTION)
    expect(screen.queryByText(/No encontré/)).toBeNull()
    fireEvent.click(screen.getByText('Reintentar'))
    await screen.findByText('Texto de Uzbekistán')

    w.summary.mockResolvedValueOnce(null)
    act(() => open('Asdfgh'))
    await screen.findByText('No encontré «Asdfgh» en Wikipedia.')
    expect(screen.queryByText(NO_CONNECTION)).toBeNull()
  })
})

describe('otras pantallas que le preguntan a Wikipedia', () => {
  it('la tarjeta distingue sin red de no existe', async () => {
    w.summary.mockImplementationOnce(offline)
    render(<WikiCard title="Lima" />)
    await screen.findByText(NO_CONNECTION)
    fireEvent.click(screen.getByText('Reintentar'))
    await screen.findByText('Resumen de Lima')
  })

  it('«Qué hay cerca» no se queda cargando para siempre', async () => {
    w.geosearch.mockImplementationOnce(offline)
    render(<FeaturePanel panel={{ kind: 'feature', title: 'Un punto', lngLat: [0, 0] }} />)
    await screen.findByText(NO_CONNECTION)
    expect(screen.queryByRole('status')).toBeNull()
    fireEvent.click(screen.getByText('Reintentar'))
    await screen.findByText(/No hay artículos de Wikipedia ubicados/)
  })
})

describe('buscador de la wiki', () => {
  const type = (value: string) => fireEvent.change(screen.getByLabelText('Buscar en la wiki'), { target: { value } })

  it('avisa cuando no encontró nada, recién al terminar', async () => {
    let finish!: (hits: wiki.SearchHit[]) => void
    w.searchFullText.mockImplementation(() => new Promise((r) => (finish = r)))
    open('Lima')
    render(<WikiView />)
    type('xqzw')
    await vi.waitFor(() => expect(w.searchFullText).toHaveBeenCalled())
    expect(screen.queryByText(/No encontré nada/)).toBeNull()
    await act(async () => finish([]))
    expect(screen.getByText('No encontré nada para «xqzw».')).toBeTruthy()
    type('')
    expect(screen.queryByText(/No encontré nada/)).toBeNull()
  })

  it('sin red lo dice y deja reintentar', async () => {
    w.searchTitles.mockImplementationOnce(offline)
    open('Lima')
    render(<WikiView />)
    type('danubio')
    await screen.findByText(NO_CONNECTION)
    expect(screen.queryByText(/No encontré nada/)).toBeNull()
    w.searchTitles.mockResolvedValue([{ title: 'Río Danubio' }])
    fireEvent.click(screen.getByText('Reintentar'))
    await screen.findByText('Río Danubio')
    expect(screen.queryByText(NO_CONNECTION)).toBeNull()
  })
})
