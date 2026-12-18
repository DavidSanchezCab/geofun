// Fronteras históricas (github.com/aourednik/historical-basemaps, vía jsDelivr) con nombres en español.
// Qué años existen se le pregunta al repositorio; el contexto de cada época sale de Wikidata.
import type { FeatureCollection, MultiPolygon, Point, Polygon } from 'geojson'
import { cachedJson, DAY } from './cache'
import { enToEsTitles } from './wiki'
import { famousEvents, type HistEvent } from './wikidata'

const REPO = 'aourednik/historical-basemaps'
const COMMIT = '2bc211ee968eef5706857a171e68c199ae47c80f' // versión fija: los archivos no cambian por debajo
const BASE = `https://cdn.jsdelivr.net/gh/${REPO}@${COMMIT}/geojson`
const PALETTE = ['#e8c39e', '#c9d8a7', '#a9c6d9', '#e3a9a1', '#d7b9e0', '#f1d98c', '#b7d3c0', '#e0b48a', '#c1c8e4', '#e6c6c6', '#cfe0b5', '#f0c9a0']

export interface HistYear {
  year: number // numeración histórica: -500 = 500 a. C. (no hay año 0)
  file: string
}

/** "world_bc323.geojson" → -323 ; "world_1492.geojson" → 1492 */
export function parseHistFile(name: string): HistYear | null {
  const m = /^world_(bc)?(\d+)\.geojson$/.exec(name)
  if (!m) return null
  const n = Number(m[2])
  return { year: m[1] ? -n : n, file: name.replace(/^world_|\.geojson$/g, '') }
}

export function fmtHistYear(year: number): string {
  return year < 0 ? `${(-year).toLocaleString('es-AR')} a. C.` : String(year)
}

/** Años disponibles, según el contenido real del repositorio. */
export async function histYears(): Promise<HistYear[]> {
  type Entry = { name: string; type: string }
  const list = await cachedJson<Entry[]>(`https://api.github.com/repos/${REPO}/contents/geojson?ref=${COMMIT}`, { ttl: 90 * DAY })
  return list
    .map((e) => parseHistFile(e.name))
    .filter((y): y is HistYear => !!y && y.year >= -3000) // antes hay muy pocos datos
    .sort((a, b) => a.year - b.year)
}

/** Los hechos más conocidos cerca de ese año (Wikidata usa año astronómico: 1 a. C. = 0). */
export async function eventsAround(year: number, years: HistYear[], max = 3): Promise<HistEvent[]> {
  const all = await famousEvents()
  const i = years.findIndex((y) => y.year === year)
  const prev = years[i - 1]?.year ?? year - 200
  const astro = (y: number) => (y < 0 ? y + 1 : y)
  // "Lo que venía pasando": desde el mapa anterior (al menos 30 años) hasta un poco después.
  const from = astro(Math.round(year - Math.max(30, year - prev)))
  const to = astro(year + 10)
  return all
    .filter((e) => e.year >= from && e.year <= to)
    .sort((a, b) => b.sitelinks - a.sitelinks)
    .slice(0, max)
    .sort((a, b) => a.year - b.year)
}

export interface HistProps {
  NAME: string | null
  SUBJECTO?: string | null
  PARTOF?: string | null
  BORDERPRECISION?: number | null
  nameEs?: string
  c: string
}

function colorFor(name: string): string {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return PALETTE[h % PALETTE.length]
}

const cache = new Map<string, Promise<FeatureCollection<Polygon | MultiPolygon, HistProps>>>()

export function loadHistYear(file: string): Promise<FeatureCollection<Polygon | MultiPolygon, HistProps>> {
  let p = cache.get(file)
  if (!p) {
    p = (async () => {
      const raw = await cachedJson<FeatureCollection<Polygon | MultiPolygon, HistProps>>(`${BASE}/world_${file}.geojson`, { ttl: 90 * DAY })
      const features = raw.features.filter((f) => f.geometry && f.properties?.NAME)
      const names = Array.from(new Set(features.map((f) => f.properties.NAME!)))
      const es = await enToEsTitles(names).catch(() => new Map<string, string>())
      for (const f of features) {
        const name = f.properties.NAME!
        f.properties.c = colorFor(f.properties.PARTOF || name)
        const t = es.get(name)
        if (t) f.properties.nameEs = t.replace(/\s*\(.*?\)\s*$/, '')
      }
      return { type: 'FeatureCollection', features }
    })()
    cache.set(file, p)
    p.catch(() => cache.delete(file))
  }
  return p
}

/** Superficie y centro de un anillo en el plano lon/lat: alcanza para elegir dónde poner un nombre, y no depende
 * del sentido en que viene dibujado el anillo. */
export function ringCenter(ring: number[][]): { area: number; coord: [number, number] } {
  let a = 0
  let cx = 0
  let cy = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x0, y0] = ring[j]
    const [x1, y1] = ring[i]
    const cross = x0 * y1 - x1 * y0
    a += cross
    cx += (x0 + x1) * cross
    cy += (y0 + y1) * cross
  }
  if (Math.abs(a) < 1e-12) {
    const n = ring.length || 1
    return { area: 0, coord: [ring.reduce((s, p) => s + p[0], 0) / n, ring.reduce((s, p) => s + p[1], 0) / n] }
  }
  return { area: Math.abs(a / 2), coord: [cx / (3 * a), cy / (3 * a)] }
}

/** Un solo nombre por estado, en su pedazo más grande. Etiquetando cada polígono, Filipinas salía tres veces y
 * cada isla de un reino repetía el nombre. */
export function histLabelPoints(fc: FeatureCollection<Polygon | MultiPolygon, HistProps>): FeatureCollection<Point, { name: string; area: number }> {
  const best = new Map<string, { area: number; coord: [number, number] }>()
  for (const f of fc.features) {
    const name = f.properties.nameEs ?? f.properties.NAME
    if (!name) continue
    const outers = f.geometry.type === 'Polygon' ? [f.geometry.coordinates[0]] : f.geometry.coordinates.map((poly) => poly[0])
    for (const ring of outers) {
      if (!ring?.length) continue
      const c = ringCenter(ring)
      const prev = best.get(name)
      if (!prev || c.area > prev.area) best.set(name, c)
    }
  }
  return {
    type: 'FeatureCollection',
    features: Array.from(best, ([name, { area, coord }]) => ({ type: 'Feature', properties: { name, area }, geometry: { type: 'Point', coordinates: coord } })),
  }
}
