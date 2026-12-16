import { describe, expect, it } from 'vitest'
import type { Polygon } from 'geojson'
import { fitBoundsOf, fmtCoord, landNeighbors } from '../geo'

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
