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
