// Datos vivos del lente Geología: sismos del USGS, límites de placas (PB2002) y volcanes de Wikidata.
import type { FeatureCollection, LineString, MultiLineString, Point } from 'geojson'
import { PLATE_BOUNDARIES_URL, QUAKE_FEEDS, VOLCANO_TYPES } from '../data/geology'
import { cachedJson, DAY } from './cache'
import { capitalize } from './text'
import { isQidLabel, parsePoint, qidOf, sparql, displayName, articleFromUrl } from './wikidata'

const MINUTE = 60_000

export interface Quake {
  id: string
  mag: number
  depth: number // km
  time: number // ms
  tsunami: boolean
  url?: string
  label: string // lo que se escribe al lado en el mapa (solo los fuertes)
}

type UsgsFeature = {
  id: string
  properties: { mag: number | null; time: number; tsunami?: number; url?: string; type?: string }
  geometry: { type: 'Point'; coordinates: [number, number, number] }
}

/** Del resumen del USGS, los sismos con magnitud y coordenadas, del más fuerte al más débil. */
export function parseQuakes(data: { features: UsgsFeature[] }): FeatureCollection<Point, Quake> {
  const features: FeatureCollection<Point, Quake>['features'] = []
  for (const f of data.features ?? []) {
    const p = f.properties
    const c = f.geometry?.coordinates
    if (p?.mag === null || p?.mag === undefined || !c || p.type !== 'earthquake') continue
    const mag = Math.round(p.mag * 10) / 10
    features.push({
      type: 'Feature',
      properties: {
        id: f.id,
        mag,
        depth: Math.max(0, Math.round(c[2] ?? 0)),
        time: p.time,
        tsunami: p.tsunami === 1,
        url: p.url,
        label: mag >= 5 ? mag.toLocaleString('es-AR', { minimumFractionDigits: 1 }) : '',
      },
      geometry: { type: 'Point', coordinates: [c[0], c[1]] },
    })
  }
  features.sort((a, b) => b.properties.mag - a.properties.mag)
  return { type: 'FeatureCollection', features }
}

/** Sismos de magnitud 2,5 o más del período elegido. Se guardan 5 minutos: el USGS los renueva cada uno. */
export async function quakes(feedId: string): Promise<FeatureCollection<Point, Quake>> {
  const feed = QUAKE_FEEDS.find((f) => f.id === feedId) ?? QUAKE_FEEDS[0]
  return parseQuakes(await cachedJson<{ features: UsgsFeature[] }>(feed.url, { ttl: 5 * MINUTE }))
}

/** "hace 3 horas", "hace 2 días"… */
export function timeAgo(time: number, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - time) / MINUTE))
  if (min < 1) return 'recién'
  if (min < 60) return `hace ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `hace ${h} ${h === 1 ? 'hora' : 'horas'}`
  const d = Math.round(h / 24)
  return `hace ${d} ${d === 1 ? 'día' : 'días'}`
}

export interface PlateBoundary {
  name: string // códigos de las dos placas, por ejemplo "NZ-SA"
  subduction: boolean
}

type PB2002 = { features: { properties: { Name?: string; Type?: string }; geometry: LineString | MultiLineString }[] }

export function parsePlateBoundaries(data: PB2002): FeatureCollection<LineString | MultiLineString, PlateBoundary> {
  return {
    type: 'FeatureCollection',
    features: (data.features ?? []).map((f) => ({
      type: 'Feature',
      properties: { name: f.properties?.Name ?? '', subduction: f.properties?.Type === 'subduction' },
      geometry: f.geometry,
    })),
  }
}

export async function plateBoundaries() {
  return parsePlateBoundaries(await cachedJson<PB2002>(PLATE_BOUNDARIES_URL, { ttl: 90 * DAY }))
}

export interface Volcano {
  qid: string
  name: string
  type: string
  elevation?: number
  article?: string
  label: string
}

/** Volcanes con coordenadas y artículo en varias Wikipedias (los conocidos). */
export async function volcanoes(): Promise<FeatureCollection<Point, Volcano>> {
  const q = `SELECT ?x ?xLabel ?tLabel ?coord ?elev ?art WHERE {
    VALUES ?t { ${VOLCANO_TYPES.map((t) => `wd:${t}`).join(' ')} }
    ?x wdt:P31 ?t ; wdt:P625 ?coord ; wikibase:sitelinks ?sl .
    FILTER(?sl >= 8)
    OPTIONAL { ?x wdt:P2044 ?elev }
    OPTIONAL { ?art schema:about ?x ; schema:isPartOf <https://es.wikipedia.org/> }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". }
  }`
  const rows = await sparql(q, 30 * DAY)
  const seen = new Set<string>()
  const features: FeatureCollection<Point, Volcano>['features'] = []
  for (const r of rows) {
    const qid = qidOf(r.x)
    if (seen.has(qid)) continue
    const coord = parsePoint(r.coord)
    const article = articleFromUrl(r.art)
    const name = displayName(isQidLabel(r.xLabel) ? undefined : r.xLabel, article)
    if (!coord || !name) continue
    seen.add(qid)
    const elevation = r.elev ? Math.round(Number(r.elev)) : undefined
    features.push({
      type: 'Feature',
      properties: {
        qid,
        name: capitalize(name),
        type: isQidLabel(r.tLabel) ? 'volcán' : r.tLabel,
        elevation: elevation && elevation > 0 ? elevation : undefined,
        article,
        label: capitalize(name),
      },
      geometry: { type: 'Point', coordinates: coord },
    })
  }
  return { type: 'FeatureCollection', features }
}
