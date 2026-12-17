// Líneas de tiempo de los países. Consultarlas en vivo a Wikidata tarda de 2 a 17 segundos, así que:
// - Las de los países del G20 se arman al publicar la app (scripts/precargar-lineas.mjs) y se sirven como
//   archivos chicos (unos 5 KB comprimidos) junto con la app. El script corre en cada publicación y una vez
//   por semana, así que siguen saliendo de Wikidata.
// - Las demás se consultan en vivo y quedan guardadas 30 días. Vencidas, se muestran igual al instante y
//   se renuevan por detrás.
import { cachedJson, DAY, HOUR } from './cache'
import { distanceToFeatureKm, loadCountries } from './geo'
import { countryTimeline, sparql, qidOf, type HistEvent } from './wikidata'

/** Carpeta de las líneas precargadas, dentro de la app publicada. */
export const PRELOAD_DIR = 'datos/lineas'

export interface PreloadIndex {
  v: 1
  generado: string
  paises: Record<string, string> // QID → nombre
}

export interface PreloadedTimeline {
  v: 1
  generado: string
  eventos: HistEvent[]
}

/** Un hecho de un estado anterior cuenta si pasó dentro del país actual o a menos de 150 km (batallas navales, costas). */
export async function liveTimeline(countryQid: string, ttl?: number): Promise<HistEvent[]> {
  const idx = await loadCountries()
  const f = idx.byQid.get(countryQid)
  return countryTimeline(countryQid, f ? (c) => distanceToFeatureKm(c, f) < 150 : undefined, 70, ttl)
}

/** Países del G20 según Wikidata (miembros actuales que son estados soberanos). */
export async function g20Countries(): Promise<{ qid: string; name: string }[]> {
  const rows = await sparql(`SELECT ?c ?cLabel WHERE {
    ?c p:P463 ?st . ?st ps:P463 wd:Q19771 . FILTER NOT EXISTS { ?st pq:P582 ?fin }
    ?c wdt:P31 wd:Q3624078 .
    SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". }
  }`)
  return rows.map((r) => ({ qid: qidOf(r.c), name: r.cLabel }))
}

const fileUrl = (name: string) => new URL(`${import.meta.env.BASE_URL}${PRELOAD_DIR}/${name}`, location.href).href

let indexPromise: Promise<Set<string>> | null = null

/** Qué países tienen la línea precargada. Sin el índice (por ejemplo, en desarrollo) no hay ninguno. */
function preloadedSet(): Promise<Set<string>> {
  indexPromise ??= cachedJson<PreloadIndex>(fileUrl('indice.json'), { ttl: 6 * HOUR })
    .then((idx) => new Set(Object.keys(idx.paises ?? {})))
    .catch(() => new Set<string>())
  return indexPromise
}

async function preloaded(countryQid: string): Promise<HistEvent[] | null> {
  if (!(await preloadedSet()).has(countryQid)) return null
  try {
    const file = await cachedJson<PreloadedTimeline>(fileUrl(`${countryQid}.json`), { ttl: DAY })
    return Array.isArray(file.eventos) ? file.eventos : null
  } catch {
    return null
  }
}

/** La línea de tiempo de un país: la precargada si la hay, si no, la consulta en vivo. */
export async function timelineOf(countryQid: string): Promise<HistEvent[]> {
  return (await preloaded(countryQid)) ?? liveTimeline(countryQid)
}

/** Al abrir un país se baja su línea si está precargada (es chica), para que la pestaña Historia abra al instante. */
export function prefetchTimeline(countryQid: string) {
  void preloaded(countryQid)
}
