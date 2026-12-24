// Los juegos abren el artículo de Wikipedia de cada respuesta por su identificador de Wikidata, no por el nombre.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { GAME_BY_ID } from '../../views/play/games'
import { PLATE_BOUNDARIES_URL } from '../../data/geology'

const caidas = vi.hoisted(() => new Set<string>()) // acciones de la API de Wikidata que no contestan

vi.mock('../../map/core', () => ({
  clearFeatureFlags: vi.fn(), fitBounds: vi.fn(), flyTo: vi.fn(), focusCountry: vi.fn(), pulseAt: vi.fn(),
  setData: vi.fn(), setFeatureFlag: vi.fn(), setPins: vi.fn(), setQuizLine: vi.fn(),
}))

vi.mock('../admin1', () => ({
  loadAdmin1: async () => ({
    shapes: { type: 'FeatureCollection', features: [] },
    provinces: [1, 2].map((i) => ({ key: `p${i}`, qid: 'Q50', name: 'La Pampa', capital: 'Santa Rosa', label: [0, 0], feature: cuadrado(0) })),
  }),
}))

function cuadrado(x: number, lado = 1) {
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[x, 0], [x, lado], [x + lado, lado], [x + lado, 0], [x, 0]]] } }
}

const TITULOS: Record<string, string> = {
  Q1: 'Granada (país)', Q11: 'Bandera de Granada (país)', Q100: 'Mar de Chukotka', Q200: 'Gran Barrera de Coral',
}

const uri = (q: string) => `http://www.wikidata.org/entity/${q}`

vi.mock('../cache', async (original) => ({
  ...(await original<typeof import('../cache')>()),
  cachedJson: async (url: string) => {
    if (url.includes('admin_0_countries')) {
      const f = cuadrado(10)
      return { type: 'FeatureCollection', features: [{ ...f, properties: { ADM0_A3: 'GRD', ISO_A2: 'GD', ISO_A3: 'GRD', NAME_ES: 'Granada', WIKIDATAID: 'Q1' } }] }
    }
    if (url.includes('marine_polys')) {
      const mar = (name_es: string, wikidataid: string, x: number, lado: number) => ({ ...cuadrado(x, lado), properties: { name_es, wikidataid } })
      return { features: [mar('mar de Chukotka.', 'Q100', 0, 1), mar('Gran barrera de coral', 'Q200', 20, 1), mar('Gran barrera de coral', 'Q200', 40, 3)] }
    }
    const u = new URL(url)
    if (u.hostname === 'query.wikidata.org') {
      const q = u.searchParams.get('query')!
      const filas = q.includes('p:P150')
        ? [{ sub: uri('Q50'), subLabel: 'La Pampa', capLabel: 'Santa Rosa', capArt: 'https://es.wikipedia.org/wiki/Santa_Rosa_(La_Pampa)' }]
        : [{ c: uri('Q1'), sov: 'true', cap: uri('Q2'), capEs: 'Saint George', capArt: 'Saint George (Granada)' }]
      return { results: { bindings: filas.map((r) => Object.fromEntries(Object.entries(r).map(([k, value]) => [k, { value }]))) } }
    }
    const action = u.searchParams.get('action')!
    if (caidas.has(action)) throw new Error('429')
    if (action === 'wbgetclaims') return { claims: { P163: [{ rank: 'normal', mainsnak: { datavalue: { value: { id: 'Q11' } } } }] } }
    return {
      entities: Object.fromEntries(u.searchParams.get('ids')!.split('|').map((id) => [id, { sitelinks: TITULOS[id] ? { eswiki: { title: TITULOS[id] } } : {} }])),
    }
  },
}))

const jugar = (id: string, count = 10, filter = 'todos') => GAME_BY_ID.get(id)!.make({ count, filter })

beforeAll(() => vi.stubGlobal('window', { innerWidth: 1200 }))
afterAll(() => vi.unstubAllGlobals())

describe('artículo de cada respuesta', () => {
  it('país, capital y bandera salen de su ítem de Wikidata', async () => {
    expect((await jugar('donde'))[0].wiki).toBe('Granada (país)')
    expect((await jugar('capitales'))[0]).toMatchObject({ answer: 'Saint George', wiki: 'Saint George (Granada)' })
    expect((await jugar('banderas'))[0].wiki).toBe('Bandera de Granada (país)')
  })

  it('la capital de una provincia conserva la aclaración del título', async () => {
    const q = (await jugar('provincias', 10, 'GRD')).find((x) => x.kind === 'text')!
    expect(q.wiki).toBe('Santa Rosa (La Pampa)')
  })

  it('una provincia sin artículo conocido no abre uno por el nombre', async () => {
    const ubicar = (await jugar('provincias', 10, 'GRD')).find((q) => q.kind === 'map')!
    expect(ubicar.answer).toBe('La Pampa')
    expect(ubicar.wiki).toBeUndefined()
  })

  it('sin la bandera se abre el país, y sin Wikidata no se adivina por el nombre', async () => {
    caidas.add('wbgetclaims')
    expect((await jugar('banderas'))[0].wiki).toBe('Granada (país)')
    caidas.add('wbgetentities')
    for (const juego of ['donde', 'banderas', 'mares']) expect((await jugar(juego))[0].wiki).toBeUndefined()
    caidas.clear()
  })
})

describe('mares', () => {
  it('una pregunta por nombre, sin el punto de más, y vale cualquiera de sus polígonos', async () => {
    const preguntas = await jugar('mares')
    expect(preguntas.map((q) => q.answer).sort()).toEqual(['Gran barrera de coral', 'mar de Chukotka'])
    const chukotka = preguntas.find((q) => q.answer === 'mar de Chukotka')!
    expect(chukotka).toMatchObject({ prompt: 'Encontrá: mar de Chukotka', wiki: 'Mar de Chukotka' })
    const toque = { properties: { name_es: 'mar de Chukotka.' } } as never
    expect(chukotka.isTarget!(toque)).toBe(true)
    expect(chukotka.evaluate!(toque, [0, 0])).toMatchObject({ ok: true, guess: 'mar de Chukotka' })
    // Errado: la distancia es al polígono más cercano de la barrera.
    const barrera = preguntas.find((q) => q.answer === 'Gran barrera de coral')!
    expect(barrera.evaluate!(undefined, [20.5, 0.5]).km).toBeLessThan(10)
    expect(barrera.evaluate!(undefined, [41.5, 1.5]).km).toBeLessThan(10)
  })
})

describe('placas tectónicas', () => {
  it('se piden de un commit fijo, no de una rama', () => {
    expect(PLATE_BOUNDARIES_URL).toMatch(/tectonicplates@[0-9a-f]{40}\//)
  })
})
