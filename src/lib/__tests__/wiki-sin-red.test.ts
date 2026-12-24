import { afterEach, describe, expect, it, vi } from 'vitest'
import { enToEsTitles, geosearch, intro, onThisDay, searchFullText, searchTitles, sectionParagraphs, sections, summary, thumbnails } from '../wiki'

afterEach(() => vi.unstubAllGlobals())

let n = 0
/** Un título distinto por pedido, para que la memoria de `cachedJson` no tape nada. */
const t = () => `Título ${n++}`

const ASKS: Record<string, () => Promise<unknown>> = {
  summary: () => summary(t()),
  searchTitles: () => searchTitles(t()),
  searchFullText: () => searchFullText(t()),
  intro: () => intro(t()),
  sections: () => sections(t()),
  sectionParagraphs: () => sectionParagraphs(t(), '1'),
  geosearch: () => geosearch(n++ / 100, 0),
  onThisDay: () => onThisDay(new Date(2026, 0, 1 + n++)),
  enToEsTitles: () => enToEsTitles([t()]),
  thumbnails: () => thumbnails([t()]),
}

describe.each(Object.entries(ASKS))('%s', (_name, ask) => {
  it('si no se le pudo preguntar a Wikipedia, falla', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
    await expect(ask()).rejects.toThrow()
    for (const status of [429, 500, 503]) {
      vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status })))
      await expect(ask()).rejects.toThrow(`HTTP ${status}`)
    }
  })

  it('si Wikipedia dice que no hay nada, contesta vacío', async () => {
    const empty = (v: unknown) => v === null || (Array.isArray(v) ? v.length : (v as Map<string, string>).size) === 0
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
    expect(await ask()).toSatisfy(empty)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')))
    expect(await ask()).toSatisfy(empty)
  })
})

describe('pedidos de a tandas', () => {
  it('si falla una tanda, quedan los títulos de las otras', async () => {
    const titles = Array.from({ length: 60 }, (_, i) => `Country ${i}`)
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        decodeURIComponent(url).includes('Country 55')
          ? new Response('', { status: 503 })
          : new Response(JSON.stringify({ query: { pages: { 1: { title: 'Country 3', langlinks: [{ '*': 'País 3' }] } } } })),
      ),
    )
    expect(await enToEsTitles(titles)).toEqual(new Map([['Country 3', 'País 3']]))
  })
})
