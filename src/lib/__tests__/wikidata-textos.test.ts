import { afterEach, describe, expect, it, vi } from 'vitest'
import { countryTimeline, isQidLabel, titleName } from '../wikidata'

afterEach(() => {
  vi.unstubAllGlobals()
})

const row = (qid: string, label: string, art?: string) => ({
  e: { value: `http://www.wikidata.org/entity/${qid}` },
  eLabel: { value: label },
  date: { value: '1920-12-17T00:00:00Z' },
  type: { value: 'http://www.wikidata.org/entity/Q7944' },
  typeLabel: { value: 'terremoto' },
  sl: { value: '4' },
  state: { value: 'http://www.wikidata.org/entity/Q414' },
  ...(art ? { art: { value: `https://es.wikipedia.org/wiki/${encodeURIComponent(art.replace(/ /g, '_'))}` } } : {}),
})

describe('nombres de los hechos', () => {
  it('titleName saca la aclaración entre paréntesis del final', () => {
    expect(titleName('Tratado de París (1783)')).toBe('Tratado de París')
    expect(titleName('Terremoto de Mendoza de 1920')).toBe('Terremoto de Mendoza de 1920')
  })

  it('usan el título del artículo de Wikipedia y no la etiqueta de Wikidata, que puede estar vandalizada', async () => {
    const store = new Map<string, Response>()
    vi.stubGlobal('caches', { open: async () => ({ match: async (k: string) => store.get(k)?.clone(), put: async (k: string, r: Response) => void store.set(k, r) }) })
    const bindings = [row('Q4560858', 'Terremoto en tu conch-a', 'Terremoto de Mendoza de 1920'), row('Q1', 'tratado de algo', 'Tratado de algo (1920)'), row('Q2', 'combate sin artículo')]
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ results: { bindings } }))))
    const names = (await countryTimeline('Q414')).map((e) => e.name).sort()
    expect(names).toEqual(['Combate sin artículo', 'Terremoto de Mendoza de 1920', 'Tratado de algo'])
  })
})

describe('textos de Wikidata que no se muestran', () => {
  it('descarta etiquetas sin traducir y valores desconocidos', () => {
    expect(isQidLabel('Q16635')).toBe(true)
    expect(isQidLabel('http://www.wikidata.org/.well-known/genid/a2eb5d8124fe3232eb2ea7bc7fc53822')).toBe(true)
    expect(isQidLabel(undefined)).toBe(true)
    expect(isQidLabel('Guam')).toBe(false)
  })
})

describe('nombres de lugares', () => {
  it('prefieren el título del artículo a una etiqueta rota', async () => {
    const { displayName } = await import('../wikidata')
    expect(displayName('provincia en Indonesia', 'Provincia de Bengkulu')).toBe('Provincia de Bengkulu')
    expect(displayName('Cuchillo amarillo', 'Yellowknife')).toBe('Yellowknife')
    expect(displayName('Hyderabad', 'Hyderabad (India)')).toBe('Hyderabad')
    expect(displayName('castello', 'Anexo:Municipios de San Marino')).toBe('castello')
    expect(displayName('Q123', undefined)).toBeUndefined()
  })
})
