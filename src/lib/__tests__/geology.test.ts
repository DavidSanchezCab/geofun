import { describe, expect, it } from 'vitest'
import { parsePlateBoundaries, parseQuakes, timeAgo } from '../geology'

const quake = (id: string, mag: number | null, coords: [number, number, number], type = 'earthquake') => ({
  id,
  properties: { mag, time: 1_000, tsunami: 0, url: `https://usgs/${id}`, type },
  geometry: { type: 'Point' as const, coordinates: coords },
})

describe('sismos del USGS', () => {
  it('ordena del más fuerte al más débil y deja afuera lo que no es un sismo o no tiene magnitud', () => {
    const fc = parseQuakes({
      features: [
        quake('a', 2.61, [10, 20, 12.4]),
        quake('b', 6.04, [-71, -33, 35]),
        quake('c', null, [0, 0, 0]),
        quake('d', 3.1, [0, 0, 1], 'quarry blast'),
      ],
    })
    expect(fc.features.map((f) => f.properties.id)).toEqual(['b', 'a'])
    expect(fc.features[0].properties).toMatchObject({ mag: 6, depth: 35, label: '6,0', tsunami: false })
    expect(fc.features[0].geometry.coordinates).toEqual([-71, -33])
    expect(fc.features[1].properties.label).toBe('') // los chicos no llevan número en el mapa
  })
  it('una profundidad negativa (sobre el nivel del mar) se muestra como 0 km', () => {
    expect(parseQuakes({ features: [quake('a', 3, [0, 0, -1.2])] }).features[0].properties.depth).toBe(0)
  })
  it('dice hace cuánto fue', () => {
    const now = 10 * 86_400_000
    expect(timeAgo(now - 20_000, now)).toBe('recién')
    expect(timeAgo(now - 5 * 60_000, now)).toBe('hace 5 min')
    expect(timeAgo(now - 60 * 60_000, now)).toBe('hace 1 hora')
    expect(timeAgo(now - 3 * 86_400_000, now)).toBe('hace 3 días')
  })
})

describe('límites de placas', () => {
  it('marca los de subducción', () => {
    const line = { type: 'LineString' as const, coordinates: [[0, 0], [1, 1]] }
    const fc = parsePlateBoundaries({
      features: [
        { properties: { Name: 'NZ-SA', Type: 'subduction' }, geometry: line },
        { properties: { Name: 'AF-AN', Type: '' }, geometry: line },
      ],
    })
    expect(fc.features.map((f) => f.properties)).toEqual([
      { name: 'NZ-SA', subduction: true },
      { name: 'AF-AN', subduction: false },
    ])
  })
})
