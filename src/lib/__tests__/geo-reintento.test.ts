import { afterEach, expect, it, vi } from 'vitest'
import { loadCountries } from '../geo'

afterEach(() => vi.unstubAllGlobals())

it('si falló la descarga de los países, el segundo intento vuelve a pedirlos', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
  await expect(loadCountries()).rejects.toThrow('Failed to fetch')
  const server = vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('sparql') ? { results: { bindings: [] } } : { features: [] })))
  vi.stubGlobal('fetch', server)
  expect((await loadCountries()).fc.features).toEqual([])
  expect(server).toHaveBeenCalled()
})
