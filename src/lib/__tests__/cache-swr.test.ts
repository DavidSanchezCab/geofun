import { afterEach, describe, expect, it, vi } from 'vitest'
import { cachedJson, DAY } from '../cache'

/** Cache Storage de mentira: alcanza con match y put. */
function fakeCaches(entries: Record<string, { body: unknown; at: number }>) {
  const store = new Map(Object.entries(entries).map(([k, v]) => [k, new Response(JSON.stringify(v.body), { headers: { 'x-geofun-at': String(v.at) } })]))
  const cache = {
    match: async (key: string) => store.get(key)?.clone(),
    put: async (key: string, res: Response) => void store.set(key, res),
  }
  return { open: async () => cache }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('cachedJson con swr', () => {
  it('si lo guardado venció, lo devuelve al instante y lo renueva por detrás', async () => {
    const url = 'https://example.org/linea-vencida.json'
    vi.stubGlobal('caches', fakeCaches({ [url]: { body: { v: 'vieja' }, at: Date.now() - 40 * DAY } }))
    let resolveFetch!: (r: Response) => void
    const fetchMock = vi.fn(() => new Promise<Response>((r) => (resolveFetch = r)))
    vi.stubGlobal('fetch', fetchMock)

    // La red todavía no contestó y ya tenemos la vieja.
    expect(await cachedJson(url, { ttl: 30 * DAY, swr: true })).toEqual({ v: 'vieja' })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    resolveFetch(new Response(JSON.stringify({ v: 'nueva' })))
    await vi.waitFor(async () => expect(await cachedJson(url, { ttl: 30 * DAY, swr: true })).toEqual({ v: 'nueva' }))
  })

  it('sin swr, con lo guardado vencido espera a la red', async () => {
    const url = 'https://example.org/sin-swr.json'
    vi.stubGlobal('caches', fakeCaches({ [url]: { body: { v: 'vieja' }, at: Date.now() - 40 * DAY } }))
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ v: 'nueva' }))))
    expect(await cachedJson(url, { ttl: 30 * DAY })).toEqual({ v: 'nueva' })
  })
})

describe('barrido de la caché', () => {
  it('borra lo guardado hace más de 120 días y deja lo reciente', async () => {
    const now = Date.now()
    const store = new Map<string, Response>([
      ['vieja', new Response('{}', { headers: { 'x-geofun-at': String(now - 200 * DAY) } })],
      ['nueva', new Response('{}', { headers: { 'x-geofun-at': String(now - 10 * DAY) } })],
      ['sin-fecha', new Response('{}')],
    ])
    const cache = {
      keys: async () => Array.from(store.keys()),
      match: async (k: string) => store.get(k)?.clone(),
      delete: async (k: string) => store.delete(k),
    }
    vi.stubGlobal('caches', { open: async () => cache })
    const { sweepCache } = await import('../cache')
    expect(await sweepCache(120 * DAY, now)).toBe(2)
    expect(Array.from(store.keys())).toEqual(['nueva'])
  })
})
