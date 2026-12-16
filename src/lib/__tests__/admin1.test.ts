import { describe, expect, it } from 'vitest'
import { kindLabel, matchNames, pluralEs } from '../admin1'
import type { Subdivision } from '../wikidata'

const sub = (qid: string, name: string, extra: Partial<Subdivision> = {}): Subdivision => ({ qid, name, types: ['provincia de Argentina'], ...extra })

describe('pluralEs', () => {
  it('pluraliza tipos de división', () => {
    expect(pluralEs('provincia')).toBe('provincias')
    expect(pluralEs('región')).toBe('regiones')
    expect(pluralEs('estado')).toBe('estados')
    expect(pluralEs('país constituyente')).toBe('país constituyentes')
  })
  it('usa singular o plural según la cantidad', () => {
    expect(kindLabel(1, 'provincia')).toBe('provincia')
    expect(kindLabel(24, 'provincia')).toBe('provincias')
    expect(kindLabel(3, '')).toBe('divisiones')
  })
})

describe('matchNames', () => {
  const subs = [
    sub('Q1', 'Provincia de La Rioja'),
    sub('Q2', 'Provincia de Buenos Aires'),
    sub('Q3', 'Provincia del Chaco'),
    sub('Q4', 'Provincia de Tierra del Fuego, Antártida e Islas del Atlántico Sur'),
  ]
  it('corrige errores de tipeo de la fuente ("La Roja")', () => {
    const m = matchNames(['La Roja'], subs, 'provincia')
    expect(m.get(0)?.qid).toBe('Q1')
  })
  it('asigna uno a uno: la Ciudad Autónoma no se queda con la provincia', () => {
    const m = matchNames(['Ciudad Autónoma de Buenos Aires', 'Buenos Aires'], subs, 'provincia')
    expect(m.get(1)?.qid).toBe('Q2')
    expect(m.get(0)).toBeUndefined()
  })
  it('reconoce nombres con "del" y nombres largos', () => {
    const m = matchNames(['Chaco', 'Tierra del Fuego'], subs, 'provincia')
    expect(m.get(0)?.qid).toBe('Q3')
    expect(m.get(1)?.qid).toBe('Q4')
  })
})

import { geoArea, geoCentroid, geoContains } from 'd3-geo'
import { rewindForD3 } from '../admin1'
import type { Polygon } from 'geojson'

describe('rewindForD3', () => {
  // Anillo antihorario (regla de la mano derecha de GeoJSON): d3 lo lee como "todo menos esto".
  const ccw: Polygon = { type: 'Polygon', coordinates: [[[-69, -33], [-68, -33], [-68, -32], [-69, -32], [-69, -33]]] }
  it('da vuelta los anillos que d3 leería como el resto del planeta', () => {
    expect(geoArea(ccw)).toBeGreaterThan(2 * Math.PI)
    const fixed = rewindForD3(ccw)
    expect(geoArea(fixed)).toBeLessThan(0.01)
    expect(geoContains({ type: 'Feature', properties: {}, geometry: fixed }, [-68.5, -32.5])).toBe(true)
    const [lng, lat] = geoCentroid(fixed)
    expect(lng).toBeCloseTo(-68.5, 0)
    expect(lat).toBeCloseTo(-32.5, 0)
  })
  it('no toca los que ya están bien', () => {
    const ok = rewindForD3(rewindForD3(ccw))
    expect(ok.coordinates).toEqual(rewindForD3(ccw).coordinates)
  })
})
