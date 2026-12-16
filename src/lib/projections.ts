// Nombre, autor, fecha y artículo de cada proyección, leídos de Wikidata.
import { DAY } from './cache'
import { isQidLabel, qidOf, sparql } from './wikidata'

export interface ProjectionMeta {
  qid: string
  label: string
  inventors: string[]
  date?: string
  wiki?: { lang: 'es' | 'en'; title: string }
}

export async function projectionMeta(qids: string[]): Promise<Map<string, ProjectionMeta>> {
  const q = `SELECT ?p ?label ?labelEn ?invLabel ?date ?es ?en WHERE {
    VALUES ?p { ${qids.map((x) => `wd:${x}`).join(' ')} }
    OPTIONAL { ?p rdfs:label ?label FILTER(LANG(?label) = "es") }
    OPTIONAL { ?p rdfs:label ?labelEn FILTER(LANG(?labelEn) = "en") }
    OPTIONAL { ?p wdt:P61 ?inv }
    OPTIONAL { ?p wdt:P575 ?date }
    OPTIONAL { ?esArt schema:about ?p ; schema:isPartOf <https://es.wikipedia.org/> ; schema:name ?es }
    OPTIONAL { ?enArt schema:about ?p ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?en }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". ?inv rdfs:label ?invLabel . }
  }`
  const rows = await sparql(q, 30 * DAY)
  const out = new Map<string, ProjectionMeta>()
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
  for (const m of out.values()) m.label = m.label[0].toUpperCase() + m.label.slice(1)
  return out
}
