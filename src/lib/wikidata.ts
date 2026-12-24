// Wikidata (SPARQL): capitales, provincias, líneas de tiempo, ríos de ciudades y datos sueltos.
import { cachedJson, DAY, HOUR, hashKey } from './cache'
import { capitalize, fmtUtcOffset, utcOffsetMinutes, wikidataYear } from './text'

const ENDPOINT = 'https://query.wikidata.org/sparql'

export type Binding = Record<string, { type: string; value: string; 'xml:lang'?: string }>
export type Row = Record<string, string>

// ---------------------------------------------------------------------------
// Consultas precargadas: las más pesadas (los países al abrir la app, los hechos famosos, los ríos…) tardan
// hasta medio minuto la primera vez. Al publicar, scripts/precargar-lineas.mjs las corre y deja el resultado
// como archivos junto con la app (se renuevan en cada publicación y los lunes). Si una consulta no está o no
// se puede bajar, se pide en vivo como siempre.

/** Carpeta de las consultas precargadas, dentro de la app publicada. Cada archivo se llama como el hash de su consulta. */
export const PRELOAD_QUERIES_DIR = 'datos/consultas'

export interface PreloadedQuery {
  v: 1
  generado: string
  filas: Row[]
}

let preloadIndex: Promise<Set<string>> | null = null

async function preloadedRows(hash: string): Promise<Row[] | null> {
  if (typeof location === 'undefined') return null // fuera del navegador (pruebas, el propio script de precarga)
  const url = (name: string) => new URL(`${import.meta.env.BASE_URL}${PRELOAD_QUERIES_DIR}/${name}`, location.href).href
  preloadIndex ??= cachedJson<{ v: 1; consultas?: string[] }>(url('indice.json'), { ttl: 6 * HOUR })
    .then((idx) => new Set(idx.consultas ?? []))
    .catch(() => new Set<string>())
  if (!(await preloadIndex).has(hash)) return null
  try {
    const file = await cachedJson<PreloadedQuery>(url(`${hash}.json`), { ttl: DAY })
    return Array.isArray(file.filas) ? file.filas : null
  } catch {
    return null
  }
}

/** Filas de una respuesta de SPARQL: cada variable con su valor como texto. */
export function bindingsToRows(bindings: Binding[]): Row[] {
  return bindings.map((b) => {
    const row: Row = {}
    for (const [k, v] of Object.entries(b)) row[k] = v.value
    return row
  })
}

/** `swr`: si lo guardado ya venció, se devuelve igual al instante y se renueva por detrás. */
export async function sparql(query: string, ttl = 7 * DAY, swr = false): Promise<Row[]> {
  const preloaded = await preloadedRows(hashKey(query))
  if (preloaded) return preloaded
  const url = `${ENDPOINT}?format=json&query=${encodeURIComponent(query)}`
  const data = await cachedJson<{ results: { bindings: Binding[] } }>(url, {
    ttl,
    swr,
    key: `sparql:${hashKey(query)}`,
    init: { headers: { Accept: 'application/sparql-results+json' } },
  })
  return bindingsToRows(data.results.bindings)
}

export const qidOf = (uri: string) => uri.slice(uri.lastIndexOf('/') + 1)

/** "Point(-58.38 -34.6)" → [lon, lat] */
export function parsePoint(wkt?: string): [number, number] | null {
  if (!wkt) return null
  const m = /Point\(([-\d.eE]+) ([-\d.eE]+)\)/.exec(wkt)
  return m ? [Number(m[1]), Number(m[2])] : null
}

/** Etiquetas sin traducir vienen como "Q12345" y los valores desconocidos como un enlace
 * (http://www.wikidata.org/.well-known/genid/…): ninguno de los dos sirve para mostrar. */
export const isQidLabel = (label?: string) => !label || /^Q\d+$/.test(label) || /^https?:\/\//.test(label)

/** Nombre según Wikipedia: el título del artículo sin la aclaración final entre paréntesis («Tratado de París (1783)»). */
export const titleName = (article: string) => article.replace(/\s*\([^)]*\)\s*$/, '').trim()

/** Nombre para mostrar: el título del artículo de Wikipedia (más vigilado) y, si no hay, la etiqueta de Wikidata.
 * Hay etiquetas rotas o vandalizadas: tres provincias de Indonesia se llamaban «provincia en Indonesia» y Yellowknife,
 * «Cuchillo amarillo». Los anexos («Anexo:Municipios de…») no son el nombre de nada. */
export function displayName(label: string | undefined, article?: string): string | undefined {
  const title = article && !/^Anexo:/i.test(article) ? titleName(article) : ''
  if (title) return title
  return isQidLabel(label) ? undefined : label
}

/** Título de un artículo a partir de su URL (https://es.wikipedia.org/wiki/R%C3%ADo_Tajo → «Río Tajo»). */
export const articleFromUrl = (url?: string) => (url ? decodeURIComponent(url.slice(url.lastIndexOf('/') + 1)).replace(/_/g, ' ') : undefined)

// ---------------------------------------------------------------------------
// Artículo de Wikipedia de cada ítem. Un nombre a secas puede no tener artículo o abrir otra cosa («Victoria»): el
// título se busca por el identificador de Wikidata. Va por la API de Wikidata y no por SPARQL, que para esto es lento
// y cuando anda mal limita a un pedido por minuto.

const API = 'https://www.wikidata.org/w/api.php?format=json&origin=*'

/** Título del artículo en Wikipedia en español de cada ítem, en pedidos de hasta 50. Los que no tienen no aparecen. */
export async function eswikiTitles(qids: string[]): Promise<Map<string, string>> {
  const ids = Array.from(new Set(qids)).filter((q) => /^Q\d+$/.test(q))
  const out = new Map<string, string>()
  type R = { entities: Record<string, { sitelinks?: { eswiki?: { title: string } }; redirects?: { from: string } }> }
  for (let i = 0; i < ids.length; i += 50) {
    const url = `${API}&action=wbgetentities&props=sitelinks&sitefilter=eswiki&ids=${ids.slice(i, i + 50).join('|')}`
    const data = await cachedJson<R>(url, { ttl: 7 * DAY })
    for (const [id, e] of Object.entries(data.entities)) {
      const title = e.sitelinks?.eswiki?.title
      // Un ítem fusionado con otro vuelve con el identificador nuevo: se anota con el que se pidió.
      if (title) out.set(e.redirects?.from ?? id, title)
    }
  }
  return out
}

/** El ítem de la bandera (P163) de cada país: la preferida y, si no hay, la primera sin fecha de fin. */
export async function flagQids(qids: string[]): Promise<Map<string, string>> {
  type Claim = { rank: string; mainsnak: { datavalue?: { value: { id: string } } }; qualifiers?: { P582?: unknown } }
  const out = new Map<string, string>()
  // De a cuatro, para no saturar Wikidata. Si la de un país falla, las demás sirven igual.
  for (let i = 0; i < qids.length; i += 4) {
    await Promise.all(
      qids.slice(i, i + 4).map(async (qid) => {
        const url = `${API}&action=wbgetclaims&property=P163&entity=${qid}`
        const data = await cachedJson<{ claims: { P163?: Claim[] } }>(url, { ttl: 30 * DAY }).catch(() => null)
        const current = (data?.claims.P163 ?? []).filter((c) => c.rank !== 'deprecated' && !c.qualifiers?.P582)
        const flag = (current.find((c) => c.rank === 'preferred') ?? current[0])?.mainsnak.datavalue?.value.id
        if (flag) out.set(qid, flag)
      }),
    )
  }
  return out
}

// ---------------------------------------------------------------------------
// Ficha de un país

export interface CountryFacts {
  capitals: { name: string; coord: [number, number] | null }[]
  languages: string[]
  currencies: string[]
  highest?: { name: string; elevation?: number }
  lowest?: { name: string; elevation?: number }
  population?: { value: number; year?: number }
  areaKm2?: number
  demonym?: string
  drivingSide?: string
  namedAfter: string[]
  inception?: string
  utcOffsets: string[]
  historyArticle?: string
  article?: string
}

export async function countryFacts(qid: string): Promise<CountryFacts> {
  const q = `SELECT ?p ?v ?vLabel ?x WHERE {
    BIND(wd:${qid} AS ?c)
    { ?c wdt:P36 ?v . BIND("capital" AS ?p) OPTIONAL { ?v wdt:P625 ?x } }
    UNION { ?c wdt:P37 ?v . BIND("idioma" AS ?p) }
    UNION { ?c wdt:P38 ?v . BIND("moneda" AS ?p) }
    UNION { ?c wdt:P610 ?v . BIND("cumbre" AS ?p) OPTIONAL { ?v wdt:P2044 ?x } }
    UNION { ?c wdt:P1589 ?v . BIND("bajo" AS ?p) OPTIONAL { ?v wdt:P2044 ?x } }
    UNION { ?c p:P1082 ?st . ?st ps:P1082 ?v . OPTIONAL { ?st pq:P585 ?x } BIND("poblacion" AS ?p) }
    UNION { ?c p:P2046/psn:P2046/wikibase:quantityAmount ?v . BIND("area" AS ?p) }
    UNION { ?c wdt:P1549 ?v . FILTER(LANG(?v) = "es") BIND("gentilicio" AS ?p) }
    UNION { ?c wdt:P1622 ?v . BIND("mano" AS ?p) }
    UNION { ?c wdt:P138 ?v . BIND("nombre" AS ?p) }
    UNION { ?c wdt:P571 ?v . BIND("fundacion" AS ?p) }
    UNION { ?c wdt:P421 ?v . BIND("huso" AS ?p) }
    UNION { ?c wdt:P2184 ?v . BIND("historia" AS ?p) OPTIONAL { ?art schema:about ?v ; schema:isPartOf <https://es.wikipedia.org/> ; schema:name ?x } }
    UNION { ?art2 schema:about ?c ; schema:isPartOf <https://es.wikipedia.org/> ; schema:name ?v . BIND("articulo" AS ?p) }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". }
  }`
  const rows = await sparql(q)
  const facts: CountryFacts = { capitals: [], languages: [], currencies: [], namedAfter: [], utcOffsets: [] }
  const label = (r: Row) => r.vLabel ?? r.v
  let popYear = -Infinity
  const offsets: number[] = []
  for (const r of rows) {
    switch (r.p) {
      case 'capital':
        if (!isQidLabel(label(r)) && !facts.capitals.some((c) => c.name === label(r))) facts.capitals.push({ name: label(r), coord: parsePoint(r.x) })
        break
      case 'idioma':
        if (!isQidLabel(label(r))) facts.languages.push(label(r))
        break
      case 'moneda':
        if (!isQidLabel(label(r))) facts.currencies.push(label(r))
        break
      case 'cumbre':
        if (!isQidLabel(label(r))) facts.highest = { name: label(r), elevation: r.x ? Number(r.x) : undefined }
        break
      case 'bajo':
        if (!isQidLabel(label(r))) facts.lowest = { name: label(r), elevation: r.x ? Number(r.x) : undefined }
        break
      case 'poblacion': {
        const year = r.x ? (wikidataYear(r.x) ?? 0) : 0
        if (year >= popYear) {
          popYear = year
          facts.population = { value: Number(r.v), year: year || undefined }
        }
        break
      }
      case 'area':
        facts.areaKm2 = Number(r.v) / 1e6
        break
      case 'gentilicio':
        facts.demonym = r.v
        break
      case 'mano':
        if (!isQidLabel(label(r))) facts.drivingSide = label(r)
        break
      case 'nombre':
        if (!isQidLabel(label(r))) facts.namedAfter.push(label(r))
        break
      case 'fundacion':
        facts.inception = r.v
        break
      case 'huso': {
        const minutes = utcOffsetMinutes(label(r))
        if (minutes !== null && !offsets.includes(minutes)) offsets.push(minutes)
        break
      }
      case 'historia':
        if (r.x) facts.historyArticle = r.x
        break
      case 'articulo':
        facts.article = r.v
        break
    }
  }
  // Ordenados por la hora y no como texto: «UTC−05:00» y «UTC−4» quedaban al revés.
  facts.utcOffsets = offsets.sort((a, b) => a - b).map(fmtUtcOffset)
  return facts
}

// ---------------------------------------------------------------------------
// Provincias / estados / regiones de un país

export interface Subdivision {
  qid: string
  name: string
  label?: string // la etiqueta de Wikidata, si el nombre salió del artículo (sirve para cruzar y como respuesta)
  nameEn?: string
  iso?: string
  capital?: string
  capitalAlt?: string[] // otros nombres de la capital (la etiqueta de Wikidata)
  capitalCoord?: [number, number] | null
  capitalArticle?: string // título del artículo, con la aclaración entre paréntesis si la tiene
  population?: number
  article?: string
  types: string[] // qué es según Wikidata ("provincia de Argentina", "estado de México"…)
}

export async function subdivisions(countryQid: string): Promise<Subdivision[]> {
  const q = `SELECT ?sub ?subLabel ?en ?iso ?capLabel ?capArt ?coord ?pop ?art ?typeLabel WHERE {
    wd:${countryQid} p:P150 ?st . ?st ps:P150 ?sub .
    OPTIONAL { ?sub wdt:P31 ?type . ?type rdfs:label ?typeLabel FILTER(LANG(?typeLabel) = "es") }
    FILTER NOT EXISTS { ?st pq:P582 ?end }
    FILTER NOT EXISTS { ?sub wdt:P576 ?diss }
    OPTIONAL { ?sub wdt:P300 ?iso }
    OPTIONAL { ?sub wdt:P36 ?cap . OPTIONAL { ?cap wdt:P625 ?coord } OPTIONAL { ?capArt schema:about ?cap ; schema:isPartOf <https://es.wikipedia.org/> } }
    OPTIONAL { ?sub wdt:P1082 ?pop }
    OPTIONAL { ?sub rdfs:label ?en FILTER(LANG(?en) = "en") }
    OPTIONAL { ?art schema:about ?sub ; schema:isPartOf <https://es.wikipedia.org/> }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". }
  }`
  const rows = await sparql(q, 30 * DAY)
  const byQid = new Map<string, Subdivision>()
  for (const r of rows) {
    const qid = qidOf(r.sub)
    const prev = byQid.get(qid)
    const art = r.art ? decodeURIComponent(r.art.slice(r.art.lastIndexOf('/') + 1)).replace(/_/g, ' ') : undefined
    const pop = r.pop ? Number(r.pop) : undefined
    if (prev) {
      if (pop && (!prev.population || pop > prev.population)) prev.population = pop
      if (r.typeLabel && !prev.types.includes(r.typeLabel)) prev.types.push(r.typeLabel)
      continue
    }
    const name = displayName(r.subLabel, art) ?? ''
    const capital = displayName(r.capLabel, articleFromUrl(r.capArt))
    byQid.set(qid, {
      types: r.typeLabel ? [r.typeLabel] : [],
      qid,
      name,
      label: !isQidLabel(r.subLabel) && r.subLabel !== name ? r.subLabel : undefined,
      nameEn: r.en,
      iso: r.iso,
      capital,
      capitalAlt: capital && !isQidLabel(r.capLabel) && r.capLabel !== capital ? [r.capLabel] : undefined,
      capitalCoord: parsePoint(r.coord),
      capitalArticle: articleFromUrl(r.capArt),
      population: pop,
      article: art,
    })
  }
  return Array.from(byQid.values()).filter((s) => !!s.name)
}

// ---------------------------------------------------------------------------
// Línea de tiempo de un país

/** Tipos de hecho histórico que se consultan. Solo se define cómo se ven; el nombre lo da Wikidata. */
export const EVENT_TYPES: Record<string, { icon: string; color: string }> = {
  Q178561: { icon: '⚔️', color: '#fb7185' }, // batalla
  Q1261499: { icon: '⚓', color: '#38bdf8' }, // combate naval
  Q198: { icon: '🔥', color: '#f97316' }, // guerra
  Q103495: { icon: '🌍', color: '#ef4444' }, // guerra mundial
  Q350604: { icon: '🛡️', color: '#f97316' }, // conflicto armado
  Q1006311: { icon: '🗽', color: '#a3e635' }, // guerra de independencia
  Q131569: { icon: '📜', color: '#fbbf24' }, // tratado
  Q625298: { icon: '🕊️', color: '#34d399' }, // tratado de paz
  Q10931: { icon: '✊', color: '#e879f9' }, // revolución
  Q124734: { icon: '🔥', color: '#e879f9' }, // rebelión
  Q1323212: { icon: '🔥', color: '#e879f9' }, // insurrección
  Q45382: { icon: '🎖️', color: '#94a3b8' }, // golpe de Estado
  Q3002772: { icon: '🏛️', color: '#94a3b8' }, // crisis política
  Q13418847: { icon: '⭐', color: '#a78bfa' }, // evento histórico
  Q8065: { icon: '🌋', color: '#f59e0b' }, // desastre natural
  Q7944: { icon: '🌋', color: '#f59e0b' }, // terremoto
  Q1361229: { icon: '🏴', color: '#fb7185' }, // conquista
  Q645883: { icon: '🎯', color: '#fb7185' }, // operación militar
  Q12737077: { icon: '🏴', color: '#94a3b8' }, // ocupación
  Q3199915: { icon: '🕯️', color: '#64748b' }, // masacre
  Q2223653: { icon: '🕯️', color: '#64748b' }, // atentado
}

const TYPE_VALUES = Object.keys(EVENT_TYPES)
  .map((q) => `wd:${q}`)
  .join(' ')

export interface HistEvent {
  qid: string
  name: string
  date: string
  year: number
  type: string
  typeLabel: string
  sitelinks: number
  coord: [number, number] | null
  article?: string
  description?: string
  state?: string // estado al que pertenece el hecho (el país o uno anterior)
}

function rowsToEvents(rows: Row[]): HistEvent[] {
  const byQid = new Map<string, HistEvent>()
  const nowYear = new Date().getFullYear()
  for (const r of rows) {
    const qid = qidOf(r.e)
    if (isQidLabel(r.eLabel) && !r.art) continue
    const year = wikidataYear(r.date)
    if (year === null || year > nowYear) continue
    const prev = byQid.get(qid)
    if (prev) {
      if (!prev.coord && r.coord) prev.coord = parsePoint(r.coord)
      continue
    }
    const art = r.art ? decodeURIComponent(r.art.slice(r.art.lastIndexOf('/') + 1)).replace(/_/g, ' ') : undefined
    // El título del artículo de Wikipedia está más vigilado que la etiqueta de Wikidata, que puede estar vandalizada
    // (el terremoto de Mendoza de 1920 figuraba con una grosería desde 2023).
    const name = (art && titleName(art)) || r.eLabel
    byQid.set(qid, {
      qid,
      name: capitalize(name),
      date: r.date,
      year,
      type: qidOf(r.type),
      typeLabel: capitalize(r.typeLabel ?? ''),
      sitelinks: Number(r.sl),
      coord: parsePoint(r.coord),
      article: art,
      description: r.desc,
      state: r.state ? qidOf(r.state) : undefined,
    })
  }
  return Array.from(byQid.values())
}

/** Hechos más conocidos de un país y de los estados que lo precedieron, ordenados por fecha.
 * Wikidata encadena predecesores muy lejos (Brasil → Portugal → … → califatos), así que los hechos de
 * estados anteriores solo entran si pasaron dentro del territorio actual (`inside`). */
export async function countryTimeline(
  countryQid: string,
  inside?: (coord: [number, number]) => boolean,
  limit = 70,
  ttl = 30 * DAY,
): Promise<HistEvent[]> {
  // El país y sus 39 estados anteriores más conocidos. Sin ordenar, en países con historia larga (Alemania,
  // China, India) el país mismo quedaba afuera de los 40 y la línea salía casi vacía.
  const q = `SELECT ?e ?eLabel ?date ?type ?typeLabel ?sl ?coord ?art ?state WHERE {
    { SELECT ?state WHERE {
        { SELECT DISTINCT ?state WHERE { wd:${countryQid} wdt:P1365* ?state } }
        OPTIONAL { ?state wikibase:sitelinks ?ssl }
        BIND(IF(?state = wd:${countryQid}, 1000000, COALESCE(?ssl, 0)) AS ?rank)
      } ORDER BY DESC(?rank) LIMIT 40 }
    VALUES ?type { ${TYPE_VALUES} }
    ?e wdt:P17 ?state ; wdt:P31 ?type ; wikibase:sitelinks ?sl .
    OPTIONAL { ?e wdt:P580 ?d1 } OPTIONAL { ?e wdt:P585 ?d2 }
    BIND(COALESCE(?d1, ?d2) AS ?date) FILTER(BOUND(?date))
    OPTIONAL { ?e wdt:P625 ?coord }
    OPTIONAL { ?art schema:about ?e ; schema:isPartOf <https://es.wikipedia.org/> }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "es". }
  } ORDER BY DESC(?sl) LIMIT ${limit * 4}`
  // Tarda varios segundos: se guarda un mes y, vencida, se muestra igual mientras se renueva.
  const events = rowsToEvents(await sparql(q, ttl, true)).filter((e) => e.state === countryQid || (inside && e.coord && inside(e.coord)))
  // Variedad: no más de la mitad de batallas, así entran tratados, revoluciones, etc.
  const battles = events.filter((e) => e.type === 'Q178561' || e.type === 'Q1261499')
  const others = events.filter((e) => e.type !== 'Q178561' && e.type !== 'Q1261499')
  const chosen = [...others.slice(0, limit), ...battles.slice(0, Math.max(Math.floor(limit / 2), limit - others.length))]
    .sort((a, b) => b.sitelinks - a.sitelinks)
    .slice(0, limit)
  return chosen.sort((a, b) => a.year - b.year || a.date.localeCompare(b.date))
}

/** Hechos famosos del mundo (para el juego "¿Cuándo pasó?"). */
export async function famousEvents(): Promise<HistEvent[]> {
  const q = `SELECT ?e ?eLabel ?desc ?date ?type ?typeLabel ?sl ?coord ?art WHERE {
    VALUES ?type { ${TYPE_VALUES} }
    ?e wdt:P31 ?type ; wikibase:sitelinks ?sl .
    FILTER(?sl >= 25)
    OPTIONAL { ?e schema:description ?desc FILTER(LANG(?desc) = "es") }
    OPTIONAL { ?e wdt:P580 ?d1 } OPTIONAL { ?e wdt:P585 ?d2 }
    BIND(COALESCE(?d1, ?d2) AS ?date) FILTER(BOUND(?date))
    OPTIONAL { ?e wdt:P625 ?coord }
    ?art schema:about ?e ; schema:isPartOf <https://es.wikipedia.org/> .
    SERVICE wikibase:label { bd:serviceParam wikibase:language "es". }
  }`
  return rowsToEvents(await sparql(q, 30 * DAY))
}

// ---------------------------------------------------------------------------
// Ciudades y sus ríos

export interface CityRiver {
  city: string
  cityQid: string
  country: string
  coord: [number, number]
  population: number
  river: string // el río más conocido de la ciudad
  riverArticle?: string
  allRivers: string[]
  fame: number // cantidad de Wikipedias con artículo sobre la ciudad
}

export async function cityRivers(): Promise<CityRiver[]> {
  const q = `SELECT ?city ?cityLabel ?csl ?countryLabel ?riverLabel ?rsl ?rart ?pop ?coord WHERE {
    ?city wdt:P31/wdt:P279? wd:Q515 ; wdt:P1082 ?pop ; wdt:P206 ?river ; wdt:P17 ?country ; wdt:P625 ?coord ; wikibase:sitelinks ?csl .
    OPTIONAL { ?rart schema:about ?river ; schema:isPartOf <https://es.wikipedia.org/> }
    FILTER(?pop > 250000)
    ?country wdt:P31 wd:Q3624078 .
    ?river wdt:P31/wdt:P279? wd:Q4022 ; wikibase:sitelinks ?rsl .
    FILTER(?rsl >= 15)
    SERVICE wikibase:label { bd:serviceParam wikibase:language "es". }
  }`
  const rows = await sparql(q, 30 * DAY)
  const byCity = new Map<string, CityRiver & { best: number }>()
  const articleOf = (url?: string) => (url ? decodeURIComponent(url.slice(url.lastIndexOf('/') + 1)).replace(/_/g, ' ') : undefined)
  for (const r of rows) {
    if (isQidLabel(r.cityLabel) || isQidLabel(r.riverLabel) || isQidLabel(r.countryLabel)) continue
    const coord = parsePoint(r.coord)
    if (!coord) continue
    const key = qidOf(r.city)
    const river = capitalize(r.riverLabel)
    const sl = Number(r.rsl)
    const prev = byCity.get(key)
    if (prev) {
      if (!prev.allRivers.includes(river)) prev.allRivers.push(river)
      if (sl > prev.best) {
        prev.best = sl
        prev.river = river
        prev.riverArticle = articleOf(r.rart)
      }
      continue
    }
    byCity.set(key, {
      city: r.cityLabel,
      cityQid: key,
      country: r.countryLabel,
      coord,
      population: Number(r.pop),
      river,
      riverArticle: articleOf(r.rart),
      allRivers: [river],
      fame: Number(r.csl),
      best: sl,
    })
  }
  return Array.from(byCity.values())
}

// ---------------------------------------------------------------------------
// Datos sueltos de cualquier ítem (para la mini wiki)

/** Qué propiedades mostrar en la mini wiki (el nombre y la unidad de cada una los da Wikidata). */
const FACT_PROPS = ['P31', 'P17', 'P131', 'P30', 'P36', 'P1082', 'P2046', 'P2044', 'P2043', 'P2053', 'P2225', 'P4511', 'P885', 'P403', 'P206', 'P610', 'P571', 'P580', 'P582', 'P585', 'P1435', 'P138']

export interface Fact {
  prop: string
  label: string
  values: string[]
  kind: 'item' | 'quantity' | 'time' | 'other'
  unit?: string
}

export async function entityFacts(qid: string): Promise<{ facts: Fact[]; coord: [number, number] | null }> {
  const q = `SELECT ?prop ?propLabel ?type ?v ?vLabel ?unitSym ?unitLabel ?coord WHERE {
    {
      VALUES ?prop { ${FACT_PROPS.map((p) => `wd:${p}`).join(' ')} }
      ?prop wikibase:claim ?claim ; wikibase:statementProperty ?ps ; wikibase:propertyType ?type .
      OPTIONAL { ?prop wikibase:statementValue ?psv }
      wd:${qid} ?claim ?st . ?st ?ps ?v ; a wikibase:BestRank .
      OPTIONAL { ?st ?psv ?node . ?node wikibase:quantityUnit ?unit . FILTER(?unit != wd:Q199)
        OPTIONAL { ?unit wdt:P5061 ?unitSym FILTER(LANG(?unitSym) IN ("mul", "en")) } }
    } UNION { wd:${qid} wdt:P625 ?coord }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". }
  }`
  const rows = await sparql(q)
  let coord: [number, number] | null = null
  const map = new Map<string, Fact>()
  for (const r of rows) {
    if (r.coord) {
      coord = coord ?? parsePoint(r.coord)
      continue
    }
    if (!r.prop) continue
    const prop = qidOf(r.prop)
    const type = r.type?.slice(r.type.lastIndexOf('#') + 1) ?? ''
    const kind: Fact['kind'] = type === 'WikibaseItem' ? 'item' : type === 'Quantity' ? 'quantity' : type === 'Time' ? 'time' : 'other'
    const value = kind === 'item' ? r.vLabel : r.v
    if (kind === 'item' && isQidLabel(value)) continue
    const fact = map.get(prop) ?? { prop, label: r.propLabel, values: [], kind }
    if (!fact.values.includes(value)) fact.values.push(value)
    if (kind === 'quantity' && !fact.unit) fact.unit = r.unitSym ?? r.unitLabel
    map.set(prop, fact)
  }
  const facts = FACT_PROPS.flatMap((p) => {
    const f = map.get(p)
    if (!f) return []
    if (f.kind === 'quantity') return [{ ...f, values: [String(Math.max(...f.values.map(Number)))] }]
    return [{ ...f, values: f.values.slice(0, 4) }]
  })
  return { facts, coord }
}
