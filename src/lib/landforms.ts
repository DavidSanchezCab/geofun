// Ejemplos reales de cada accidente geográfico, buscados en Wikidata.
import { CONCEPTS, type Concept } from '../data/landforms'
import { cachedJson, DAY } from './cache'
import { isQidLabel, parsePoint, qidOf, sparql } from './wikidata'

/** Wikipedia → Wikidata: el identificador de cada concepto sale del artículo, no de una tabla. */
export async function conceptQids(): Promise<Map<string, string>> {
  const titles = CONCEPTS.map((c) => c.wiki)
  const out = new Map<string, string>()
  for (let i = 0; i < titles.length; i += 50) {
    const chunk = titles.slice(i, i + 50)
    const url = `https://es.wikipedia.org/w/api.php?action=query&prop=pageprops&ppprop=wikibase_item&redirects=1&titles=${encodeURIComponent(chunk.join('|'))}&format=json&origin=*`
    type R = {
      query: {
        normalized?: { from: string; to: string }[]
        redirects?: { from: string; to: string }[]
        pages: Record<string, { title: string; pageprops?: { wikibase_item?: string } }>
      }
    }
    const data = await cachedJson<R>(url, { ttl: 30 * DAY })
    const byTitle = new Map(Object.values(data.query.pages).map((p) => [p.title, p.pageprops?.wikibase_item]))
    for (const c of CONCEPTS) {
      let t = c.wiki
      t = data.query.normalized?.find((n) => n.from === t)?.to ?? t
      t = data.query.redirects?.find((r) => r.from === t)?.to ?? t
      const qid = byTitle.get(t)
      if (qid) out.set(c.id, qid)
    }
  }
  return out
}

export interface Example {
  qid: string
  name: string
  coord: [number, number]
  zoom: number
  sitelinks: number
  country?: string
  article?: string
}

/** Zoom para "ver entero" un lugar a partir de su superficie o largo (si Wikidata los tiene). */
export function zoomFor(areaKm2?: number, lengthKm?: number): number {
  const width = areaKm2 ? 2 * Math.sqrt(areaKm2) : lengthKm ? lengthKm : undefined
  if (!width) return 9
  return Math.max(3, Math.min(14, Math.log2(78_000 / width)))
}

export async function examplesOf(conceptQid: string, opts: { country?: string; limit?: number } = {}): Promise<Example[]> {
  const limit = opts.limit ?? 8
  const country = opts.country ? `?x wdt:P17 wd:${opts.country} .` : 'FILTER(?sl >= 12)'
  const q = `SELECT ?x ?xLabel ?coord ?sl ?countryLabel ?area ?len ?art WHERE {
    ?x wdt:P31 wd:${conceptQid} ; wikibase:sitelinks ?sl ; wdt:P625 ?coord .
    ${country}
    OPTIONAL { ?x wdt:P17 ?country }
    OPTIONAL { ?x wdt:P2046 ?area }
    OPTIONAL { ?x wdt:P2043 ?len }
    OPTIONAL { ?art schema:about ?x ; schema:isPartOf <https://es.wikipedia.org/> }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". }
  } ORDER BY DESC(?sl) LIMIT ${limit * 4}`
  const rows = await sparql(q, 30 * DAY)
  const seen = new Map<string, Example>()
  for (const r of rows) {
    const qid = qidOf(r.x)
    if (seen.has(qid) || isQidLabel(r.xLabel)) continue
    const coord = parsePoint(r.coord)
    if (!coord) continue
    const art = r.art ? decodeURIComponent(r.art.slice(r.art.lastIndexOf('/') + 1)).replace(/_/g, ' ') : undefined
    seen.set(qid, {
      qid,
      name: r.xLabel,
      coord,
      zoom: zoomFor(r.area ? Number(r.area) : undefined, r.len ? Number(r.len) : undefined),
      sitelinks: Number(r.sl),
      country: r.countryLabel && !isQidLabel(r.countryLabel) ? r.countryLabel : undefined,
      article: art,
    })
    if (seen.size >= limit) break
  }
  return Array.from(seen.values())
}

/** Tipos (P31) de un lugar, con su nombre en español. */
export async function itemTypes(qid: string): Promise<{ qid: string; label: string }[]> {
  const rows = await sparql(`SELECT ?t ?tLabel WHERE { wd:${qid} wdt:P31 ?t . SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". } }`, 30 * DAY)
  return rows.filter((r) => !isQidLabel(r.tLabel)).map((r) => ({ qid: qidOf(r.t), label: r.tLabel }))
}

/** Si alguno de esos tipos es un concepto del glosario, devuelve cuál. */
export async function conceptForTypes(types: string[]): Promise<Concept | null> {
  const qids = await conceptQids()
  for (const c of CONCEPTS) {
    const q = qids.get(c.id)
    if (q && types.includes(q)) return c
  }
  return null
}
