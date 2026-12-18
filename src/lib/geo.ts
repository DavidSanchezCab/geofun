// Países: la geometría viene de Natural Earth (dominio público, vía jsDelivr) y todo lo demás
// (nombres alternativos, continente, si es un Estado soberano, capitales) se consulta en Wikidata.
// Nada de esto está escrito a mano: si el mundo cambia, la app se entera sola.
import { geoArea, geoBounds, geoContains, geoDistance } from 'd3-geo'
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon } from 'geojson'
import { cachedJson, DAY } from './cache'
import { displayName, parsePoint, qidOf, sparql } from './wikidata'

export const NE = 'https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@v5.1.2/geojson'

export interface Capital {
  name: string
  names: string[] // en español primero, después otros nombres aceptados
  coord: [number, number] | null
}

export interface CountryProps {
  id: string // ADM0_A3 de Natural Earth
  iso2: string
  iso3: string
  name: string
  alt: string[] // nombres aceptados al escribir
  qid: string
  continents: string[]
  pop: number
  color: number // 1..7: Natural Earth asigna colores para que dos vecinos no se repitan
  labelX: number
  labelY: number
  sovereign: boolean
  sovereignOf: string // país del que depende (Natural Earth)
  capitals: Capital[]
  tiny: boolean
}

export type CountryFeature = Feature<Polygon | MultiPolygon, CountryProps>

export interface CountryIndex {
  fc: FeatureCollection<Polygon | MultiPolygon, CountryProps>
  byId: Map<string, CountryFeature>
  byQid: Map<string, CountryFeature>
  bounds: Map<string, [number, number, number, number]>
  labels: FeatureCollection
  /** Estados soberanos según Wikidata: son los que entran en los juegos. */
  quiz: CountryFeature[]
  /** Vecinos por tierra calculados con la geometría (comparten frontera). */
  neighbors: Map<string, Set<string>>
  continents: string[]
}

type Raw = FeatureCollection<Polygon | MultiPolygon, Record<string, string | number | null>>

export interface Meta {
  label?: string
  alias: Set<string>
  continents: Set<string>
  sovereign: boolean
  capitals: Map<string, Capital>
}

async function countryMeta(qids: string[]): Promise<Map<string, Meta>> {
  const q = `SELECT ?c ?label ?alias ?contLabel ?sov ?cap ?capEs ?capEn ?capArt ?capCoord WHERE {
    VALUES ?c { ${qids.map((x) => `wd:${x}`).join(' ')} }
    OPTIONAL { ?c rdfs:label ?label FILTER(LANG(?label) = "es") }
    OPTIONAL { ?c skos:altLabel ?alias FILTER(LANG(?alias) = "es") }
    OPTIONAL { ?c wdt:P30 ?cont . ?cont rdfs:label ?contLabel FILTER(LANG(?contLabel) = "es") }
    OPTIONAL { ?c wdt:P31 wd:Q3624078 . BIND(true AS ?sov) }
    OPTIONAL {
      ?c wdt:P36 ?cap .
      OPTIONAL { ?cap rdfs:label ?capEs FILTER(LANG(?capEs) = "es") }
      OPTIONAL { ?cap rdfs:label ?capEn FILTER(LANG(?capEn) = "en") }
      OPTIONAL { ?cap wdt:P625 ?capCoord }
      OPTIONAL { ?capArtUrl schema:about ?cap ; schema:isPartOf <https://es.wikipedia.org/> ; schema:name ?capArt }
    }
  }`
  const rows = await sparql(q, 30 * DAY)
  const out = new Map<string, Meta>()
  for (const r of rows) {
    const qid = qidOf(r.c)
    let m = out.get(qid)
    if (!m) out.set(qid, (m = { alias: new Set(), continents: new Set(), sovereign: false, capitals: new Map() }))
    if (r.label) m.label = r.label
    if (r.alias) m.alias.add(r.alias)
    if (r.contLabel) m.continents.add(r.contLabel)
    if (r.sov) m.sovereign = true
    if (r.cap) {
      const key = qidOf(r.cap)
      const prev = m.capitals.get(key)
      // Primero el título del artículo de Wikipedia, que está más vigilado que la etiqueta (ver displayName).
      const names = [displayName(undefined, r.capArt), r.capEs, r.capEn].filter((x): x is string => !!x)
      if (!prev && names.length) m.capitals.set(key, { name: names[0], names: Array.from(new Set(names)), coord: parsePoint(r.capCoord) })
      else if (prev && !prev.coord) prev.coord = parsePoint(r.capCoord)
    }
  }
  return out
}

/** Vecinos por tierra: dos países son vecinos si sus polígonos comparten vértices de frontera. */
export function landNeighbors(features: { id: string; geometry: Polygon | MultiPolygon }[]): Map<string, Set<string>> {
  const owners = new Map<string, Set<string>>()
  for (const f of features) {
    const rings = f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat()
    for (const ring of rings) {
      for (const [x, y] of ring) {
        const k = `${x.toFixed(4)},${y.toFixed(4)}`
        let set = owners.get(k)
        if (!set) owners.set(k, (set = new Set()))
        set.add(f.id)
      }
    }
  }
  const shared = new Map<string, number>()
  for (const set of owners.values()) {
    if (set.size < 2) continue
    const ids = Array.from(set)
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const k = ids[i] < ids[j] ? `${ids[i]}|${ids[j]}` : `${ids[j]}|${ids[i]}`
        shared.set(k, (shared.get(k) ?? 0) + 1)
      }
  }
  const out = new Map<string, Set<string>>()
  for (const [k, n] of shared) {
    if (n < 2) continue // un solo punto en común no es una frontera
    const [a, b] = k.split('|')
    if (!out.has(a)) out.set(a, new Set())
    if (!out.has(b)) out.set(b, new Set())
    out.get(a)!.add(b)
    out.get(b)!.add(a)
  }
  return out
}

let indexPromise: Promise<CountryIndex> | null = null

const META_TIMEOUT_MS = 10_000

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms)
    p.then(
      (v) => {
        clearTimeout(t)
        resolve(v)
      },
      (e) => {
        clearTimeout(t)
        reject(e)
      },
    )
  })
}

/** Si Wikidata no contesta: Estado soberano según Natural Earth (un país que es su propio soberano). */
export function neSovereign(p: Record<string, string | number | null>): boolean {
  return ['Sovereign country', 'Country', 'Sovereignty', 'Disputed'].includes(String(p.TYPE)) && p.ADMIN === p.SOVEREIGNT
}

const loadRaw = () => cachedJson<Raw>(`${NE}/ne_50m_admin_0_countries.geojson`, { ttl: 60 * DAY })
const qidsOf = (raw: Raw) => raw.features.map((f) => String(f.properties.WIKIDATAID ?? '')).filter(Boolean)

/** Para el script de precarga: la misma consulta de países que hace la app, pero falla si Wikidata no responde
 * (la app, en cambio, sigue con Natural Earth). */
export async function fetchCountryMeta(): Promise<number> {
  return (await countryMeta(qidsOf(await loadRaw()))).size
}

export function loadCountries(): Promise<CountryIndex> {
  indexPromise ??= (async () => {
    const raw = await loadRaw()
    const qids = qidsOf(raw)
    // La primera vez, con Wikidata lento, esta consulta tardaba casi medio minuto y el mundo no aparecía.
    // Si no llega a tiempo se arranca con lo que trae Natural Earth y, cuando llega, se completa el índice.
    const metaPromise = countryMeta(qids)
    const meta = await withTimeout(metaPromise, META_TIMEOUT_MS).catch(() => null)
    const byId = new Map<string, CountryFeature>()
    const byQid = new Map<string, CountryFeature>()
    const bounds = new Map<string, [number, number, number, number]>()
    const features: CountryFeature[] = []
    for (const f of raw.features) {
      const p = f.properties
      const id = String(p.ADM0_A3)
      const qid = String(p.WIKIDATAID ?? '')
      const name = String(p.NAME_ES ?? p.NAME)
      const props: CountryProps = {
        id,
        iso2: String(p.ISO_A2_EH ?? p.ISO_A2 ?? '').toLowerCase(),
        iso3: String(p.ISO_A3_EH ?? p.ISO_A3 ?? id),
        name,
        alt: Array.from(new Set([name, String(p.NAME_EN ?? ''), String(p.NAME ?? '')].filter(Boolean))),
        qid,
        continents: [],
        pop: Number(p.POP_EST ?? 0),
        color: Number(p.MAPCOLOR7 ?? 1),
        labelX: Number(p.LABEL_X),
        labelY: Number(p.LABEL_Y),
        sovereign: neSovereign(p),
        sovereignOf: String(p.SOVEREIGNT ?? ''),
        capitals: [],
        tiny: geoArea(f) < 2e-5,
      }
      const feature: CountryFeature = { type: 'Feature', id, properties: props, geometry: f.geometry }
      features.push(feature)
      byId.set(id, feature)
      if (qid) byQid.set(qid, feature)
      const [[w, s], [e, n]] = geoBounds(feature)
      bounds.set(id, [w, s, e, n])
    }
    const labels: FeatureCollection = {
      type: 'FeatureCollection',
      features: features.map((f) => ({
        type: 'Feature',
        id: f.properties.id,
        properties: { id: f.properties.id, name: f.properties.name, pop: f.properties.pop },
        geometry: { type: 'Point', coordinates: [f.properties.labelX, f.properties.labelY] },
      })),
    }
    const index: CountryIndex = {
      fc: { type: 'FeatureCollection', features },
      byId,
      byQid,
      bounds,
      labels,
      quiz: [],
      neighbors: landNeighbors(features.map((f) => ({ id: f.properties.id, geometry: f.geometry }))),
      continents: [],
    }
    if (meta) applyMeta(index, meta)
    else {
      applyMeta(index, new Map())
      metaPromise.then((m) => applyMeta(index, m)).catch(() => {})
    }
    return index
  })()
  indexPromise.catch(() => (indexPromise = null))
  return indexPromise
}

/** Completa el índice con lo de Wikidata: nombres alternativos, continentes, soberanía y capitales.
 * Sin datos de un país, queda lo de Natural Earth. Modifica el índice en el lugar (también si llega tarde). */
export function applyMeta(index: CountryIndex, meta: Map<string, Meta>) {
  for (const f of index.fc.features) {
    const p = f.properties
    const m = meta.get(p.qid)
    if (!m) continue
    p.alt = Array.from(new Set([...p.alt, m.label ?? '', ...m.alias].filter(Boolean)))
    p.continents = Array.from(m.continents)
    p.sovereign = m.sovereign
    p.capitals = Array.from(m.capitals.values())
  }
  index.quiz = index.fc.features.filter((f) => f.properties.sovereign)
  index.continents = Array.from(new Set(index.quiz.flatMap((f) => f.properties.continents))).sort((a, b) => a.localeCompare(b, 'es'))
}

export function countryAt(index: CountryIndex, lng: number, lat: number): CountryFeature | null {
  for (const f of index.fc.features) {
    const b = index.bounds.get(f.properties.id)
    if (!b) continue
    const [w, s, e, n] = b
    if (lat < s || lat > n) continue
    const inLng = w <= e ? lng >= w && lng <= e : lng >= w || lng <= e
    if (!inLng) continue
    if (geoContains(f, [lng, lat])) return f
  }
  return null
}

/** Distancia en km sobre la esfera. */
export function distanceKm(a: [number, number], b: [number, number]): number {
  return geoDistance(a, b) * 6371
}

/** Distancia aproximada (km) entre un punto y el borde más cercano de un polígono. */
export function distanceToFeatureKm(point: [number, number], feature: Feature<Geometry>): number {
  if (geoContains(feature, point)) return 0
  let best = Infinity
  const visit = (coords: number[][]) => {
    for (let i = 0; i < coords.length; i += 2) {
      const d = geoDistance(point, coords[i] as [number, number])
      if (d < best) best = d
    }
  }
  const g = feature.geometry
  if (g.type === 'Polygon') g.coordinates.forEach(visit)
  else if (g.type === 'MultiPolygon') g.coordinates.forEach((poly) => poly.forEach(visit))
  return best * 6371
}

/** Límites listos para fitBounds, aun si el país cruza el antimeridiano (Rusia, Fiyi, EE. UU.). */
export function fitBoundsOf(b: [number, number, number, number]): [[number, number], [number, number]] {
  const [w, s, e, n] = b
  return w <= e ? [[w, s], [e, n]] : [[w, s], [e + 360, n]]
}

export function flagUrl(iso2: string, width: 40 | 80 | 160 | 320 = 160): string {
  return `https://flagcdn.com/w${width}/${iso2.toLowerCase()}.png`
}

export function hasFlag(iso2: string): boolean {
  return /^[a-z]{2}$/.test(iso2)
}

/** Formato "34,6° S · 58,4° O" */
export function fmtCoord([lng, lat]: [number, number]): string {
  const f = (v: number) => Math.abs(v).toLocaleString('es-AR', { maximumFractionDigits: 2 })
  return `${f(lat)}° ${lat >= 0 ? 'N' : 'S'} · ${f(lng)}° ${lng >= 0 ? 'E' : 'O'}`
}

/** País de quien usa la app, según la región del idioma del navegador (es-AR → Argentina). */
export function homeRegion(): string | null {
  for (const lang of navigator.languages ?? [navigator.language]) {
    const region = /^[a-z]{2,3}-([A-Z]{2})\b/i.exec(lang)?.[1]
    if (region) return region.toLowerCase()
  }
  return null
}

export async function homeCountry(): Promise<CountryFeature | null> {
  const region = homeRegion()
  if (!region) return null
  const idx = await loadCountries()
  return idx.fc.features.find((f) => f.properties.iso2 === region) ?? null
}
