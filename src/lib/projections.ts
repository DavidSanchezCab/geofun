// Nombre, autor, fecha y artículo de cada proyección, leídos de Wikidata.
import { DAY } from './cache'
import { capitalize } from './text'
import { isQidLabel, qidOf, sparql } from './wikidata'

export interface ProjectionMeta {
  qid: string
  label: string
  inventors: string[]
  date?: string
  wiki?: { lang: 'es' | 'en'; title: string }
}

/** `parentArticle`: para las familias (conforme, equivalente…), que a veces no tienen artículo en español. */
export async function projectionMeta(qids: string[], { parentArticle = false } = {}): Promise<Map<string, ProjectionMeta>> {
  const parentPattern = parentArticle
    ? 'OPTIONAL { ?p wdt:P279 ?par . ?par wikibase:sitelinks ?parSl . ?parArt schema:about ?par ; schema:isPartOf <https://es.wikipedia.org/> ; schema:name ?parEs }'
    : ''
  const q = `SELECT ?p ?label ?labelEn ?invLabel ?date ?es ?en ?parEs ?parSl WHERE {
    VALUES ?p { ${qids.map((x) => `wd:${x}`).join(' ')} }
    OPTIONAL { ?p rdfs:label ?label FILTER(LANG(?label) = "es") }
    OPTIONAL { ?p rdfs:label ?labelEn FILTER(LANG(?labelEn) = "en") }
    OPTIONAL { ?p wdt:P61 ?inv }
    OPTIONAL { ?p wdt:P575 ?date }
    OPTIONAL { ?esArt schema:about ?p ; schema:isPartOf <https://es.wikipedia.org/> ; schema:name ?es }
    OPTIONAL { ?enArt schema:about ?p ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?en }
    ${parentPattern}
    SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". ?inv rdfs:label ?invLabel . }
  }`
  const rows = await sparql(q, 30 * DAY)
  const out = new Map<string, ProjectionMeta>()
  // Sin artículo en español («proyección conforme», «proyección equivalente»), mejor el de la clase de la que es un
  // tipo, en español, que el artículo en inglés. Si hay varias, la más específica: la que tiene menos Wikipedias.
  const parent = new Map<string, { title: string; sl: number }>()
  for (const r of rows) {
    if (!r.parEs) continue
    const qid = qidOf(r.p)
    const sl = Number(r.parSl)
    const prev = parent.get(qid)
    if (!prev || sl < prev.sl) parent.set(qid, { title: r.parEs, sl })
  }
  for (const r of rows) {
    const qid = qidOf(r.p)
    const m = out.get(qid) ?? { qid, label: r.label ?? r.labelEn ?? qid, inventors: [] }
    if (r.invLabel && !isQidLabel(r.invLabel) && !m.inventors.includes(r.invLabel)) m.inventors.push(r.invLabel)
    if (r.date && !m.date) m.date = r.date
    if (!m.wiki && r.es) m.wiki = { lang: 'es', title: r.es }
    if (!m.wiki && r.en) m.wiki = { lang: 'en', title: r.en }
    if (r.es) m.wiki = { lang: 'es', title: r.es }
    out.set(qid, m)
  }
  for (const m of out.values()) {
    m.label = capitalize(m.label)
    const par = parent.get(m.qid)
    if (m.wiki?.lang !== 'es' && par) m.wiki = { lang: 'es', title: par.title }
  }
  return out
}
