import { describe, expect, it } from 'vitest'
import type { Polygon } from 'geojson'
import { applyMeta, fitBoundsOf, fmtCoord, landNeighbors, neSovereign, type CountryFeature, type CountryIndex } from '../geo'

const square = (x: number, y: number): Polygon => ({
  type: 'Polygon',
  coordinates: [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]],
})

describe('landNeighbors', () => {
  it('son vecinos los que comparten un borde, no un solo punto', () => {
    const n = landNeighbors([
      { id: 'A', geometry: square(0, 0) },
      { id: 'B', geometry: square(1, 0) }, // comparte borde con A
      { id: 'C', geometry: square(1, 1) }, // toca a A solo en una esquina
      { id: 'D', geometry: square(5, 5) }, // isla
    ])
    expect(Array.from(n.get('A') ?? [])).toEqual(['B'])
    expect(n.get('B')?.has('C')).toBe(true)
    expect(n.get('A')?.has('C')).toBe(false)
    expect(n.has('D')).toBe(false)
  })
})

describe('fitBoundsOf', () => {
  it('arregla los países que cruzan el antimeridiano', () => {
    expect(fitBoundsOf([170, -20, -170, -10])).toEqual([[170, -20], [190, -10]])
    expect(fitBoundsOf([-70, -55, -53, -21])).toEqual([[-70, -55], [-53, -21]])
  })
})

describe('fmtCoord', () => {
  it('usa N/S y E/O', () => {
    expect(fmtCoord([-58.38, -34.6])).toBe('34,6° S · 58,38° O')
  })
})

describe('países sin Wikidata', () => {
  it('Natural Earth alcanza para saber qué es un Estado soberano', () => {
    expect(neSovereign({ TYPE: 'Sovereign country', ADMIN: 'Argentina', SOVEREIGNT: 'Argentina' })).toBe(true)
    expect(neSovereign({ TYPE: 'Sovereignty', ADMIN: 'Cuba', SOVEREIGNT: 'Cuba' })).toBe(true)
    expect(neSovereign({ TYPE: 'Dependency', ADMIN: 'Aruba', SOVEREIGNT: 'Netherlands' })).toBe(false)
    expect(neSovereign({ TYPE: 'Country', ADMIN: 'Greenland', SOVEREIGNT: 'Denmark' })).toBe(false)
  })
  it('lo de Wikidata completa el índice aunque llegue tarde', () => {
    const f = { type: 'Feature', id: 'ARG', geometry: square(0, 0), properties: { id: 'ARG', qid: 'Q414', name: 'Argentina', alt: ['Argentina'], continents: [], sovereign: false, capitals: [] } } as unknown as CountryFeature
    const index = { fc: { type: 'FeatureCollection', features: [f] }, quiz: [], continents: [] } as unknown as CountryIndex
    applyMeta(index, new Map())
    expect(index.quiz).toEqual([])
    applyMeta(index, new Map([['Q414', { label: 'Argentina', alias: new Set(['República Argentina']), continents: new Set(['América del Sur']), sovereign: true, capitals: new Map([['Q1486', { name: 'Buenos Aires', names: ['Buenos Aires'], coord: null }]]) }]]))
    expect(index.quiz).toEqual([f])
    expect(index.continents).toEqual(['América del Sur'])
    expect(f.properties.capitals[0].name).toBe('Buenos Aires')
    expect(f.properties.alt).toContain('República Argentina')
  })
})
