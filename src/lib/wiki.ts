// Wikipedia en español: resúmenes, búsqueda, secciones, artículos cercanos y "un día como hoy".
import { cachedJson, DAY, HOUR } from './cache'

const ES = 'https://es.wikipedia.org'

export interface WikiSummary {
  title: string
  displaytitle?: string
  description?: string
  extract: string
  thumbnail?: { source: string; width: number; height: number }
  originalimage?: { source: string; width: number; height: number }
  coordinates?: { lat: number; lon: number }
  content_urls?: { desktop: { page: string } }
  wikibase_item?: string
  type?: string
}

export function pageUrl(title: string, lang = 'es'): string {
  return `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`
}

export async function summary(title: string, lang = 'es'): Promise<WikiSummary | null> {
  const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}?redirect=true`
  try {
    const data = await cachedJson<WikiSummary>(url, { ttl: 7 * DAY })
    return data?.extract !== undefined ? data : null
  } catch {
    return null
  }
}

export interface SearchHit {
  title: string
  description?: string
  thumbnail?: string
}

export async function searchTitles(q: string, limit = 8): Promise<SearchHit[]> {
  if (!q.trim()) return []
  const url = `${ES}/w/rest.php/v1/search/title?q=${encodeURIComponent(q)}&limit=${limit}`
  type R = { pages: { title: string; description?: string | null; thumbnail?: { url: string } | null }[] }
  try {
    const data = await cachedJson<R>(url, { ttl: DAY })
    return data.pages.map((p) => ({
      title: p.title,
      description: p.description ?? undefined,
      thumbnail: p.thumbnail?.url ? (p.thumbnail.url.startsWith('//') ? `https:${p.thumbnail.url}` : p.thumbnail.url) : undefined,
    }))
  } catch {
    return []
  }
}

/** Búsqueda de texto completo (cuando el título exacto no aparece). */
export async function searchFullText(q: string, limit = 8): Promise<SearchHit[]> {
  const url = `${ES}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=${limit}&format=json&origin=*`
  type R = { query: { search: { title: string; snippet: string }[] } }
  try {
    const data = await cachedJson<R>(url, { ttl: DAY })
    return data.query.search.map((s) => ({ title: s.title, description: s.snippet.replace(/<[^>]+>/g, '') }))
  } catch {
    return []
  }
}

/** Introducción completa en texto plano (varios párrafos). */
export async function intro(title: string): Promise<string | null> {
  const url = `${ES}/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&redirects=1&titles=${encodeURIComponent(title)}&format=json&origin=*`
  type R = { query: { pages: Record<string, { extract?: string; missing?: string }> } }
  try {
    const data = await cachedJson<R>(url, { ttl: 7 * DAY })
    const page = Object.values(data.query.pages)[0]
    return page?.extract ?? null
  } catch {
    return null
  }
}

export interface WikiSection {
  index: string
  line: string
  level: string
  number: string
}

export async function sections(title: string): Promise<WikiSection[]> {
  const url = `${ES}/w/api.php?action=parse&page=${encodeURIComponent(title)}&prop=sections&redirects=1&format=json&origin=*`
  type R = { parse?: { sections: WikiSection[] } }
  try {
    const data = await cachedJson<R>(url, { ttl: 7 * DAY })
    return (data.parse?.sections ?? []).map((s) => ({ ...s, line: s.line.replace(/<[^>]+>/g, '') }))
  } catch {
    return []
  }
}

/** Párrafos de una sección, ya sin HTML ni llamadas a notas. */
export async function sectionParagraphs(title: string, index: string, max = 4): Promise<string[]> {
  const url = `${ES}/w/api.php?action=parse&page=${encodeURIComponent(title)}&section=${index}&prop=text&redirects=1&disableeditsection=1&format=json&origin=*`
  type R = { parse?: { text: { '*': string } } }
  try {
    const data = await cachedJson<R>(url, { ttl: 7 * DAY })
    const html = data.parse?.text['*']
    if (!html) return []
    const doc = new DOMParser().parseFromString(html, 'text/html')
    doc.querySelectorAll('sup, .reference, .mw-ref, style, table, .noprint').forEach((n) => n.remove())
    return Array.from(doc.querySelectorAll('p'))
      .map((p) => (p.textContent ?? '').replace(/\[\d+\]/g, '').replace(/\s+/g, ' ').trim())
      .filter((t) => t.length > 40)
      .slice(0, max)
  } catch {
    return []
  }
}

export interface GeoHit {
  title: string
  lat: number
  lon: number
  dist: number
}

export async function geosearch(lat: number, lon: number, radius = 10000, limit = 12): Promise<GeoHit[]> {
  const r = Math.min(10000, Math.max(10, Math.round(radius)))
  const url = `${ES}/w/api.php?action=query&list=geosearch&gscoord=${lat.toFixed(4)}|${lon.toFixed(4)}&gsradius=${r}&gslimit=${limit}&format=json&origin=*`
  type R = { query?: { geosearch: GeoHit[] } }
  try {
    const data = await cachedJson<R>(url, { ttl: 7 * DAY })
    return data.query?.geosearch ?? []
  } catch {
    return []
  }
}

/** Saca las coordenadas que Wikipedia deja pegadas en el texto ("36°36′N 89°36′O / 36.600, -89.600"). */
export function cleanInlineCoords(text: string): string {
  return text
    .replace(/,?\s*\d{1,3}°(?:\s*\d{1,2}′)?(?:\s*\d{1,2}(?:[.,]\d+)?″)?\s*[NS][^)]*?[EOW](?:\uFEFF|\s)*\/[^)]*/g, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export interface OnThisDayEvent {
  text: string
  year: number
  pages: { title: string; normalizedtitle?: string; extract?: string; thumbnail?: { source: string }; coordinates?: { lat: number; lon: number } }[]
}

export async function onThisDay(date = new Date()): Promise<OnThisDayEvent[]> {
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  const url = `${ES}/api/rest_v1/feed/onthisday/events/${mm}/${dd}`
  try {
    const data = await cachedJson<{ events: OnThisDayEvent[] }>(url, { ttl: 12 * HOUR })
    return (data.events ?? []).map((e) => ({ ...e, text: cleanInlineCoords(e.text) }))
  } catch {
    return []
  }
}

/** Traduce títulos de la Wikipedia en inglés a sus artículos en español (de a 50 por pedido). */
export async function enToEsTitles(titles: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const unique = Array.from(new Set(titles.filter(Boolean)))
  for (let i = 0; i < unique.length; i += 50) {
    const chunk = unique.slice(i, i + 50)
    const url = `https://en.wikipedia.org/w/api.php?action=query&prop=langlinks&lllang=es&lllimit=max&redirects=1&titles=${encodeURIComponent(chunk.join('|'))}&format=json&origin=*`
    type R = {
      query?: {
        normalized?: { from: string; to: string }[]
        redirects?: { from: string; to: string }[]
        pages: Record<string, { title: string; langlinks?: { '*': string }[] }>
      }
    }
    try {
      const data = await cachedJson<R>(url, { ttl: 30 * DAY })
      const q = data.query
      if (!q) continue
      const byTitle = new Map<string, string>()
      for (const p of Object.values(q.pages)) {
        const es = p.langlinks?.[0]?.['*']
        if (es) byTitle.set(p.title, es)
      }
      for (const original of chunk) {
        let t = original
        t = q.normalized?.find((n) => n.from === t)?.to ?? t
        t = q.redirects?.find((r) => r.from === t)?.to ?? t
        const es = byTitle.get(t)
        if (es) out.set(original, es)
      }
    } catch {
      // seguimos con lo que haya
    }
  }
  return out
}

/** Título del artículo en español para un ítem de Wikidata. */
export async function titleForQid(qid: string): Promise<string | null> {
  const url = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qid}&props=sitelinks&sitefilter=eswiki|enwiki&format=json&origin=*`
  type R = { entities: Record<string, { sitelinks?: Record<string, { title: string }> }> }
  try {
    const data = await cachedJson<R>(url, { ttl: 30 * DAY })
    const links = data.entities[qid]?.sitelinks
    return links?.eswiki?.title ?? null
  } catch {
    return null
  }
}

/** Miniaturas de varios artículos en un solo pedido. */
/**
 * La imagen principal de un artículo a un ancho razonable. La original suele pesar más de 1 MB;
 * 960 px es uno de los anchos que Wikimedia ya tiene generados y alcanza para celular y compu.
 */
export function pageImage(s: Pick<WikiSummary, 'thumbnail' | 'originalimage'>, width = 960): string | undefined {
  const original = s.originalimage
  if (!s.thumbnail) return original?.source
  if (original && original.width <= width) return original.source
  return s.thumbnail.source.replace(/\/\d+px-/, `/${width}px-`)
}

export async function thumbnails(titles: string[], size = 240): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const unique = Array.from(new Set(titles.filter(Boolean)))
  for (let i = 0; i < unique.length; i += 50) {
    const chunk = unique.slice(i, i + 50)
    const url = `${ES}/w/api.php?action=query&prop=pageimages&piprop=thumbnail&pithumbsize=${size}&redirects=1&titles=${encodeURIComponent(chunk.join('|'))}&format=json&origin=*`
    type R = {
      query?: {
        normalized?: { from: string; to: string }[]
        redirects?: { from: string; to: string }[]
        pages: Record<string, { title: string; thumbnail?: { source: string } }>
      }
    }
    try {
      const data = await cachedJson<R>(url, { ttl: 30 * DAY })
      const q = data.query
      if (!q) continue
      const byTitle = new Map(Object.values(q.pages).map((p) => [p.title, p.thumbnail?.source]))
      for (const original of chunk) {
        let t = original
        t = q.normalized?.find((n) => n.from === t)?.to ?? t
        t = q.redirects?.find((r) => r.from === t)?.to ?? t
        const src = byTitle.get(t)
        if (src) out.set(original, src)
      }
    } catch {
      // sin miniaturas no pasa nada
    }
  }
  return out
}
