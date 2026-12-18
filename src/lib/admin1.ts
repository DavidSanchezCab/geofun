// Provincias / estados / regiones de cualquier país: límites de geoBoundaries + datos de Wikidata.
// geoBoundaries a veces trae nombres con errores ("La Roja" por "La Rioja"): se corrigen
// cruzándolos con Wikidata, que además aporta la capital de cada una.
import { geoArea, geoBounds, geoCentroid, geoContains } from 'd3-geo'
import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon } from 'geojson'
import { cachedJson, DAY } from './cache'
import { levenshtein, normalize } from './text'
import { subdivisions, type Subdivision } from './wikidata'

export const PROVINCE_COLORS = ['#fca5a5', '#fdba74', '#fcd34d', '#bef264', '#86efac', '#5eead4', '#7dd3fc', '#a5b4fc', '#d8b4fe', '#f9a8d4']

export interface Province {
  key: string
  name: string
  shapeName: string
  qid?: string
  capital?: string
  capitalAlt?: string[]
  capitalCoord?: [number, number] | null
  population?: number
  article?: string
  label: [number, number]
  feature: Feature<Polygon | MultiPolygon>
}

export interface Admin1Data {
  provinces: Province[]
  shapes: FeatureCollection
  labels: FeatureCollection
  capitals: FeatureCollection
  kind: string // según Wikidata: "provincia", "estado", "región"…
}

/** Plural simple en castellano: "provincia" → "provincias", "región" → "regiones". */
export function pluralEs(word: string): string {
  const w = word.trim()
  if (!w) return w
  if (/[aeiouáéó]$/i.test(w)) return `${w}s`
  if (/z$/i.test(w)) return `${w.slice(0, -1)}ces`
  const unaccented = w.replace(/([áéíóú])([^aeiouáéíóú]*)$/i, (_, v: string, rest: string) => v.normalize('NFD').replace(/\p{Diacritic}/gu, '') + rest)
  return `${unaccented}es`
}

export function kindLabel(count: number, kind: string): string {
  const k = kind || 'división'
  return count === 1 ? k : pluralEs(k)
}

/** "provincia de Argentina" → "provincia": el tipo más común entre las divisiones, sin el país. */
function commonKind(subs: Subdivision[]): string {
  const counts = new Map<string, number>()
  for (const s of subs)
    for (const t of s.types) {
      const word = t.replace(/\s+(de|del)\s+.*$/i, '').trim()
      counts.set(word, (counts.get(word) ?? 0) + 1)
    }
  return Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}

/** d3 trabaja sobre la esfera y usa el sentido de los anillos para saber qué es "adentro": si un
 * polígono viene al revés, lo interpreta como todo el planeta menos ese polígono. Lo damos vuelta. */
export function rewindForD3<G extends Polygon | MultiPolygon>(geometry: G): G {
  const fix = (rings: number[][][]) => (geoArea({ type: 'Polygon', coordinates: rings }) > 2 * Math.PI ? rings.map((r) => r.slice().reverse()) : rings)
  if (geometry.type === 'Polygon') return { ...geometry, coordinates: fix(geometry.coordinates) }
  return { ...geometry, coordinates: (geometry as MultiPolygon).coordinates.map(fix) } as G
}

const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function stripKind(name: string, kind: string): string {
  if (!kind) return name
  const first = kind.split(' ')[0]
  // "Provincia de La Rioja" → "La Rioja" (el artículo es parte del nombre); "Provincia del Chaco" → "Chaco"
  return name.replace(new RegExp(`^${escapeRe(first)}\\s+(del|de)\\s+`, 'i'), '')
}

/** Asignación uno a uno entre formas y entradas de Wikidata, de la coincidencia más segura a la menos. */
export function matchNames(shapeNames: string[], subs: Subdivision[], kind = ''): Map<number, Subdivision> {
  const key = (name: string) => normalize(stripKind(name, kind))
  const pairs: { s: number; w: number; score: number }[] = []
  shapeNames.forEach((name, s) => {
    const a = key(name)
    subs.forEach((sub, w) => {
      const names = [sub.name, sub.label ?? '', sub.nameEn ?? ''].filter(Boolean).map(key)
      let score = 0
      for (const b of names) {
        if (!a || !b) continue
        if (a === b) score = Math.max(score, 100)
        else {
          const d = levenshtein(a, b)
          if (d <= Math.max(1, Math.floor(Math.min(a.length, b.length) / 6))) score = Math.max(score, 80 - d * 5)
          else if (a.length > 4 && b.length > 4 && (a.includes(b) || b.includes(a))) score = Math.max(score, 50)
        }
      }
      if (score) pairs.push({ s, w, score })
    })
  })
  pairs.sort((x, y) => y.score - x.score)
  const usedS = new Set<number>()
  const usedW = new Set<number>()
  const out = new Map<number, Subdivision>()
  for (const p of pairs) {
    if (usedS.has(p.s) || usedW.has(p.w)) continue
    usedS.add(p.s)
    usedW.add(p.w)
    out.set(p.s, subs[p.w])
  }
  return out
}

/** Un punto bien adentro del polígono más grande, para poner la etiqueta. */
function labelPoint(feature: Feature<Polygon | MultiPolygon>): [number, number] {
  const polys: Polygon[] =
    feature.geometry.type === 'Polygon'
      ? [feature.geometry]
      : feature.geometry.coordinates.map((c) => ({ type: 'Polygon', coordinates: c }))
  let biggest = polys[0]
  let bestArea = -1
  for (const p of polys) {
    const a = geoArea(p)
    if (a > bestArea && a < 2 * Math.PI) {
      bestArea = a
      biggest = p
    }
  }
  const c = geoCentroid(biggest) as [number, number]
  if (geoContains(biggest, c)) return c
  const [[w, s], [e, n]] = geoBounds(biggest)
  let best: [number, number] = c
  let bestScore = -Infinity
  const ring = biggest.coordinates[0]
  for (let i = 1; i < 16; i++) {
    for (let j = 1; j < 16; j++) {
      const pt: [number, number] = [w + ((e - w) * i) / 16, s + ((n - s) * j) / 16]
      if (!geoContains(biggest, pt)) continue
      let minD = Infinity
      for (let k = 0; k < ring.length; k += 3) {
        const dx = ring[k][0] - pt[0]
        const dy = ring[k][1] - pt[1]
        minD = Math.min(minD, dx * dx + dy * dy)
      }
      if (minD > bestScore) {
        bestScore = minD
        best = pt
      }
    }
  }
  return best
}

/** Colores sin que dos vecinas compartan (vecinas = comparten vértices). */
function colorize(features: Feature<Polygon | MultiPolygon>[]): number[] {
  const owners = new Map<string, Set<number>>()
  features.forEach((f, i) => {
    const rings = f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat()
    for (const ring of rings) {
      for (const [x, y] of ring) {
        const k = `${x.toFixed(3)},${y.toFixed(3)}`
        let set = owners.get(k)
        if (!set) owners.set(k, (set = new Set()))
        set.add(i)
      }
    }
  })
  const neighbors = features.map(() => new Set<number>())
  for (const set of owners.values()) {
    if (set.size < 2) continue
    for (const a of set) for (const b of set) if (a !== b) neighbors[a].add(b)
  }
  const colors: number[] = []
  features.forEach((_, i) => {
    const used = new Set(Array.from(neighbors[i]).map((n) => colors[n]).filter((c) => c !== undefined))
    let c = i % PROVINCE_COLORS.length
    for (let k = 0; k < PROVINCE_COLORS.length; k++) {
      const cand = (i * 3 + k) % PROVINCE_COLORS.length
      if (!used.has(cand)) {
        c = cand
        break
      }
    }
    colors[i] = c
  })
  return colors
}

export async function loadAdmin1(iso3: string, qid: string): Promise<Admin1Data | null> {
  type Meta = { simplifiedGeometryGeoJSON?: string; gjDownloadURL?: string }
  let meta: Meta
  try {
    meta = await cachedJson<Meta>(`https://www.geoboundaries.org/api/current/gbOpen/${iso3}/ADM1/`, { ttl: 30 * DAY })
  } catch {
    return null
  }
  const url = meta.simplifiedGeometryGeoJSON ?? meta.gjDownloadURL
  if (!url) return null
  const [raw, subs] = await Promise.all([
    cachedJson<FeatureCollection<Polygon | MultiPolygon, { shapeName: string; shapeISO?: string }>>(url, { ttl: 60 * DAY }),
    qid ? subdivisions(qid).catch(() => [] as Subdivision[]) : Promise.resolve([] as Subdivision[]),
  ])
  const feats = raw.features
    .filter((f) => f.geometry && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon'))
    .map((f) => ({ ...f, geometry: rewindForD3(f.geometry) }))
  const kind = commonKind(subs)
  // Primero por código ISO 3166-2 (lo más seguro), después por nombre.
  const byIso = new Map(subs.filter((s) => s.iso).map((s) => [s.iso!.toUpperCase(), s]))
  const matched = new Map<number, Subdivision>()
  feats.forEach((f, i) => {
    const iso = f.properties.shapeISO?.toUpperCase()
    const hit = iso ? byIso.get(iso) : undefined
    if (hit) matched.set(i, hit)
  })
  const restIdx = feats.map((_, i) => i).filter((i) => !matched.has(i))
  const usedQids = new Set(Array.from(matched.values()).map((s) => s.qid))
  const byName = matchNames(
    restIdx.map((i) => feats[i].properties.shapeName),
    subs.filter((s) => !usedQids.has(s.qid)),
    kind,
  )
  byName.forEach((sub, j) => matched.set(restIdx[j], sub))

  const colors = colorize(feats)
  const provinces: Province[] = feats.map((f, i) => {
    const sub = matched.get(i)
    const cleanName = sub ? stripKind(sub.name, kind) : f.properties.shapeName
    return {
      key: `${iso3}-${i}`,
      name: cleanName,
      shapeName: f.properties.shapeName,
      qid: sub?.qid,
      capital: sub?.capital,
      capitalAlt: sub?.capitalAlt,
      capitalCoord: sub?.capitalCoord,
      population: sub?.population,
      article: sub?.article,
      label: labelPoint(f),
      feature: { ...f, properties: { key: `${iso3}-${i}`, name: cleanName, c: PROVINCE_COLORS[colors[i]] } },
    }
  })
  provinces.sort((a, b) => a.name.localeCompare(b.name, 'es'))

  const labels: FeatureCollection<Point> = {
    type: 'FeatureCollection',
    features: provinces.map((p) => ({ type: 'Feature', properties: { name: p.name, key: p.key }, geometry: { type: 'Point', coordinates: p.label } })),
  }
  const capitals: FeatureCollection<Point> = {
    type: 'FeatureCollection',
    features: provinces
      .filter((p) => p.capital && p.capitalCoord)
      .map((p) => ({ type: 'Feature', properties: { name: p.capital!, key: p.key }, geometry: { type: 'Point', coordinates: p.capitalCoord! } })),
  }
  return {
    provinces,
    shapes: { type: 'FeatureCollection', features: provinces.map((p) => p.feature) },
    labels,
    capitals,
    kind,
  }
}

// ---------------------------------------------------------------------------
// Segundo nivel (departamentos, partidos, condados…) dentro de una provincia

export interface Admin2 {
  key: string
  name: string
  center: [number, number]
}

export interface Admin2Data {
  items: Admin2[]
  shapes: FeatureCollection
  labels: FeatureCollection
  kind: string // como lo llama geoBoundaries ("departments", "Counties"…)
}

/** Divisiones de segundo nivel que caen dentro de una provincia (se pide solo cuando hace falta). */
export async function loadAdmin2In(iso3: string, province: Province): Promise<Admin2Data | null> {
  type Meta = { simplifiedGeometryGeoJSON?: string; boundaryCanonical?: string }
  let meta: Meta
  try {
    meta = await cachedJson<Meta>(`https://www.geoboundaries.org/api/current/gbOpen/${iso3}/ADM2/`, { ttl: 30 * DAY })
  } catch {
    return null
  }
  if (!meta.simplifiedGeometryGeoJSON) return null
  const raw = await cachedJson<FeatureCollection<Polygon | MultiPolygon, { shapeName: string }>>(meta.simplifiedGeometryGeoJSON, { ttl: 60 * DAY })
  const inside = raw.features
    .filter((f) => f.geometry && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon'))
    .map((f) => ({ ...f, geometry: rewindForD3(f.geometry) }))
    .filter((f) => geoContains(province.feature, labelPoint(f)))
  const items: Admin2[] = inside
    .map((f, i) => ({ key: `${province.key}-${i}`, name: f.properties.shapeName, center: labelPoint(f) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
  const byIndex = inside.map((f, i) => ({ ...f, properties: { key: `${province.key}-${i}`, name: f.properties.shapeName } }))
  return {
    items,
    shapes: { type: 'FeatureCollection', features: byIndex },
    labels: {
      type: 'FeatureCollection',
      features: items.map((it) => ({ type: 'Feature', properties: { name: it.name, key: it.key }, geometry: { type: 'Point', coordinates: it.center } })),
    },
    kind: meta.boundaryCanonical ?? '',
  }
}
