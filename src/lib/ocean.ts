// Datos vivos del océano: fecha de cada capa de la NASA y rasgos del fondo marino desde Wikidata.
import type { FeatureCollection, Point } from 'geojson'
import { gibsDomains, gibsLegend, gibsMetadata, OCEAN_FEATURE_CONCEPTS, type OceanLayer } from '../data/ocean'
import { CONCEPT_BY_ID } from '../data/landforms'
import { cachedJson, DAY } from './cache'
import { conceptQids } from './landforms'
import { capitalize } from './text'
import { isQidLabel, parsePoint, qidOf, sparql } from './wikidata'

const dateCache = new Map<string, Promise<string | null>>()

/** De la respuesta "DescribeDomains" ("inicio/fin/periodo,inicio/fin/periodo…"), la última fecha con datos. */
export function lastDateFromDomains(xml: string): string | null {
  const domain = /<Domain>([^<]*)<\/Domain>/.exec(xml)?.[1] ?? ''
  const ends = domain
    .split(',')
    .map((part) => part.split('/')[1] ?? part.split('/')[0])
    .filter((x) => /^\d{4}-\d{2}-\d{2}/.test(x))
  return ends.length ? ends[ends.length - 1].slice(0, 10) : null
}

/** Última fecha con datos de una capa de GIBS (consulta "DescribeDomains"). */
export function latestDate(layer: OceanLayer): Promise<string | null> {
  let p = dateCache.get(layer.id)
  if (!p) {
    p = (async () => {
      const today = new Date().toISOString().slice(0, 10)
      try {
        const res = await fetch(gibsDomains(layer, '2000-01-01', today))
        if (!res.ok) return null
        return lastDateFromDomains(await res.text())
      } catch {
        return null
      }
    })()
    dateCache.set(layer.id, p)
  }
  return p
}

export interface LayerInfo {
  title: string
  measurement?: string
  period?: string
  legend: string
}

export async function layerInfo(layer: OceanLayer): Promise<LayerInfo> {
  type M = { title?: string; measurement?: string; layerPeriod?: string }
  const meta = await cachedJson<M>(gibsMetadata(layer.gibs), { ttl: 30 * DAY }).catch(() => ({}) as M)
  return { title: meta.title ?? layer.gibs, measurement: meta.measurement, period: meta.layerPeriod, legend: gibsLegend(layer.legend) }
}

export interface OceanFeature {
  qid: string
  name: string
  concept: string
  coord: [number, number]
  depth?: number
  article?: string
}

/** Fosas, dorsales, corrientes y montes submarinos que tienen coordenadas en Wikidata. */
export async function oceanFeatures(): Promise<FeatureCollection<Point, OceanFeature & { label: string; emoji: string }>> {
  const qids = await conceptQids()
  const pairs = OCEAN_FEATURE_CONCEPTS.map((id) => [id, qids.get(id)] as const).filter((p): p is readonly [string, string] => !!p[1])
  const values = pairs.map(([, q]) => `wd:${q}`).join(' ')
  const q = `SELECT ?x ?xLabel ?t ?coord ?depth ?art WHERE {
    VALUES ?t { ${values} }
    ?x wdt:P31 ?t ; wdt:P625 ?coord ; wikibase:sitelinks ?sl .
    FILTER(?sl >= 6)
    OPTIONAL { ?x wdt:P4511 ?depth }
    OPTIONAL { ?art schema:about ?x ; schema:isPartOf <https://es.wikipedia.org/> }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". }
  }`
  const rows = await sparql(q, 30 * DAY)
  const byConceptQid = new Map(pairs.map(([id, q]) => [q, id]))
  const seen = new Set<string>()
  const features: FeatureCollection<Point, OceanFeature & { label: string; emoji: string }>['features'] = []
  for (const r of rows) {
    const qid = qidOf(r.x)
    if (seen.has(qid) || isQidLabel(r.xLabel)) continue
    const coord = parsePoint(r.coord)
    if (!coord) continue
    seen.add(qid)
    const concept = byConceptQid.get(qidOf(r.t)) ?? 'fosa'
    const depth = r.depth ? Number(r.depth) : undefined
    const name = capitalize(r.xLabel)
    features.push({
      type: 'Feature',
      properties: {
        qid,
        name,
        concept,
        coord,
        depth,
        article: r.art ? decodeURIComponent(r.art.slice(r.art.lastIndexOf('/') + 1)).replace(/_/g, ' ') : undefined,
        label: depth ? `${name}\n${depth.toLocaleString('es-AR')} m` : name,
        emoji: CONCEPT_BY_ID.get(concept)?.emoji ?? '•',
      },
      geometry: { type: 'Point', coordinates: coord },
    })
  }
  return { type: 'FeatureCollection', features }
}

