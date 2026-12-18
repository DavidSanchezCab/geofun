import { describe, expect, it } from 'vitest'
import { fmtHistYear, histLabelPoints, parseHistFile } from '../history'
import { daylightPolygon, subsolarPoint } from '../sun'
import { lastDateFromDomains } from '../ocean'
import { zoomFor } from '../landforms'
import { hashKey, withTimeout } from '../cache'

describe('mapas históricos', () => {
  it('lee los nombres de archivo del repositorio', () => {
    expect(parseHistFile('world_bc323.geojson')).toEqual({ year: -323, file: 'bc323' })
    expect(parseHistFile('world_1492.geojson')).toEqual({ year: 1492, file: '1492' })
    expect(parseHistFile('places.geojson')).toBeNull()
    expect(parseHistFile('world_bc300.qmd')).toBeNull()
  })
  it('muestra años antes de Cristo', () => {
    expect(fmtHistYear(-323)).toBe('323 a. C.')
    expect(fmtHistYear(1500)).toBe('1500')
  })
})

describe('sol', () => {
  it('en el solsticio de junio, al mediodía de Greenwich, el Sol está sobre el trópico de Cáncer', () => {
    const [lng, lat] = subsolarPoint(new Date(Date.UTC(2026, 5, 21, 12, 0, 0)))
    expect(lat).toBeGreaterThan(23)
    expect(lat).toBeLessThan(23.6)
    expect(Math.abs(lng)).toBeLessThan(3)
  })
  it('en diciembre está iluminado el polo sur', () => {
    const ring = daylightPolygon(new Date(Date.UTC(2026, 11, 21, 12))).geometry.coordinates[0]
    expect(ring.some(([, lat]) => lat < -89)).toBe(true)
  })
})

describe('NASA GIBS', () => {
  it('toma la última fecha con datos', () => {
    const xml = '<Domains><DimensionDomain><Domain>2002-06-01/2021-02-19/P1D,2024-07-07/2024-07-17/P5D</Domain></DimensionDomain></Domains>'
    expect(lastDateFromDomains(xml)).toBe('2024-07-17')
    expect(lastDateFromDomains('<Domain></Domain>')).toBeNull()
  })
})

describe('utilidades', () => {
  it('a más superficie, menos zoom', () => {
    expect(zoomFor(1_000_000)).toBeLessThan(zoomFor(100))
    expect(zoomFor()).toBe(9)
  })
  it('hashKey es estable y distingue textos', () => {
    expect(hashKey('abc')).toBe(hashKey('abc'))
    expect(hashKey('abc')).not.toBe(hashKey('abd'))
  })
})

import { cleanInlineCoords } from '../wiki'
describe('textos de Wikipedia', () => {
  it('saca coordenadas pegadas en el texto', () => {
    const t = 'en Nueva Madrid (Estados Unidos, 36°36′N 89°36′O\uFEFF / \uFEFF36.600, -89.600), un terremoto cambia el cauce del Misisipi.'
    expect(cleanInlineCoords(t)).toBe('en Nueva Madrid (Estados Unidos), un terremoto cambia el cauce del Misisipi.')
  })
  it('no toca textos sin coordenadas', () => {
    expect(cleanInlineCoords('en Nueva York (Estados Unidos), un incendio.')).toBe('en Nueva York (Estados Unidos), un incendio.')
  })
})

describe('rutas', () => {
  it('una dirección con un «%» suelto no rompe la app', async () => {
    const { parseHash } = await import('../../store')
    expect(parseHash('#/wiki/R%C3%ADo_Tajo')).toEqual({ view: 'wiki', param: 'Río Tajo' })
    expect(parseHash('#/wiki/100%')).toEqual({ view: 'wiki', param: '100%' })
    expect(parseHash('#/cualquiercosa')).toEqual({ view: 'explorar', param: null })
  })
})

describe('nombres en el mapa histórico', () => {
  it('cada estado lleva un solo nombre, en su pedazo más grande', () => {
    const sq = (x: number, y: number, size: number) => [[[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]]]
    const fc = {
      type: 'FeatureCollection' as const,
      features: [
        { type: 'Feature' as const, properties: { NAME: 'Philippines', nameEs: 'Filipinas', c: '' }, geometry: { type: 'MultiPolygon' as const, coordinates: [sq(0, 0, 1), sq(10, 10, 4), sq(20, 0, 2)] } },
        { type: 'Feature' as const, properties: { NAME: 'Philippines', nameEs: 'Filipinas', c: '' }, geometry: { type: 'Polygon' as const, coordinates: sq(30, 0, 1) } },
        // dibujado al revés: igual cuenta
        { type: 'Feature' as const, properties: { NAME: 'Ming Chinese Empire', c: '' }, geometry: { type: 'Polygon' as const, coordinates: [sq(50, 0, 2)[0].slice().reverse()] } },
      ],
    }
    const pts = histLabelPoints(fc)
    expect(pts.features.map((f) => f.properties.name)).toEqual(['Filipinas', 'Ming Chinese Empire'])
    expect(pts.features[0].geometry.coordinates).toEqual([12, 12])
    expect(pts.features[1].geometry.coordinates).toEqual([51, 1])
  })
})

describe('withTimeout', () => {
  it('no espera de más a una consulta lenta, y deja pasar a las rápidas', async () => {
    const slow = new Promise((r) => setTimeout(() => r('tarde'), 200))
    await expect(withTimeout(slow, 20)).rejects.toThrow('timeout')
    await expect(withTimeout(Promise.resolve('ya'), 20)).resolves.toBe('ya')
    await expect(withTimeout(Promise.reject(new Error('falló')), 20)).rejects.toThrow('falló')
  })
})
