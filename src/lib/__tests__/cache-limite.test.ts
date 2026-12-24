import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cachedJson, DAY } from '../cache'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** Un servidor de mentira: empieza a contestar a los `first` ms y manda cada pedazo cuando le toca.
 * Como el de verdad, si le cortan el pedido la promesa (o la lectura) falla con el motivo del corte. */
function fakeServer(first: number, chunks: { after: number; text: string }[], end = true) {
  return vi.fn((_url: string, init?: RequestInit) => {
    const signal = init?.signal
    return new Promise<Response>((resolve, reject) => {
      signal?.addEventListener('abort', () => reject(signal.reason))
      setTimeout(() => {
        const body = new ReadableStream<Uint8Array>({
          async start(ctrl) {
            signal?.addEventListener('abort', () => ctrl.error(signal.reason))
            for (const c of chunks) {
              await new Promise((r) => setTimeout(r, c.after))
              if (signal?.aborted) return
              ctrl.enqueue(new TextEncoder().encode(c.text))
            }
            if (end) ctrl.close()
          },
        })
        resolve(new Response(body))
      }, first)
    })
  })
}

/** Cómo terminó una promesa a los `ms`: «sigue» si todavía no contestó. */
async function after(p: Promise<unknown>, ms: number) {
  let state: unknown = 'sigue'
  p.then(
    (v) => (state = v),
    (e: Error) => (state = `error: ${e.message}`),
  )
  await vi.advanceTimersByTimeAsync(ms)
  return state
}

describe('límite por falta de avance', () => {
  it('una fuente que nunca contesta se corta, y otro intento vuelve a pedir', async () => {
    const server = fakeServer(1e9, [])
    vi.stubGlobal('fetch', server)
    const url = 'https://es.wikipedia.org/colgada'
    expect(await after(cachedJson(url), 25_000)).toBe('error: es.wikipedia.org dejó de responder')
    void cachedJson(url).catch(() => {})
    await vi.advanceTimersByTimeAsync(0)
    expect(server).toHaveBeenCalledTimes(2)
  })

  it('corta también una descarga que empezó y se quedó quieta', async () => {
    vi.stubGlobal('fetch', fakeServer(100, [{ after: 100, text: '{"v":' }], false))
    expect(await after(cachedJson('https://example.org/a-medias'), 25_000)).toBe('error: example.org dejó de responder')
  })

  it('una descarga lenta que avanza llega entera, aunque tarde minutos', async () => {
    const parts = ['{"v":"', 'ñ', ...Array.from({ length: 10 }, () => 'a'), '"}']
    vi.stubGlobal('fetch', fakeServer(5_000, parts.map((text) => ({ after: 15_000, text }))))
    expect(await after(cachedJson('https://example.org/lenta'), 240_000)).toEqual({ v: `ñ${'a'.repeat(10)}` })
  })

  it('a Wikidata le da tiempo a pensar la consulta', async () => {
    vi.stubGlobal('fetch', fakeServer(40_000, [{ after: 1, text: '[1]' }]))
    expect(await after(cachedJson('https://query.wikidata.org/sparql?query=x'), 45_000)).toEqual([1])
  })

  it('si se corta y había algo guardado, aunque vencido, usa eso', async () => {
    const old = new Response('{"v":"vieja"}', { headers: { 'x-geofun-at': String(Date.now() - 40 * DAY) } })
    vi.stubGlobal('caches', { open: async () => ({ match: async () => old.clone(), put: async () => {} }) })
    vi.stubGlobal('fetch', fakeServer(1e9, []))
    expect(await after(cachedJson('https://example.org/vencida-colgada', { ttl: DAY }), 25_000)).toEqual({ v: 'vieja' })
  })
})
