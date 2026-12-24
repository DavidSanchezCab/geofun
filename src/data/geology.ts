// Fuentes del lente Geología. Acá solo se elige qué pedir; los sismos, las placas y los volcanes
// se bajan en el momento (USGS, PB2002 y Wikidata).

export interface QuakeFeed {
  id: string
  label: string // texto del botón
  url: string // resumen GeoJSON del USGS (se actualiza cada minuto)
}

const USGS = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary'

export const QUAKE_FEEDS: QuakeFeed[] = [
  { id: 'dia', label: 'Último día', url: `${USGS}/2.5_day.geojson` },
  { id: 'semana', label: 'Última semana', url: `${USGS}/2.5_week.geojson` },
  { id: 'mes', label: 'Mes (los fuertes)', url: `${USGS}/4.5_month.geojson` },
]

export const DEFAULT_QUAKE_FEED = 'semana'

/** Límites de placas de Bird (2003), "PB2002", en GeoJSON. */
export const PLATE_BOUNDARIES_URL = 'https://cdn.jsdelivr.net/gh/fraxen/tectonicplates@339b0c56563c118307b1f4542703047f5f698fae/GeoJSON/PB2002_boundaries.json'

/**
 * Tipos de volcán de Wikidata que se muestran (los más usados). Se listan en vez de pedir todas las
 * subclases de "volcán" porque esa consulta tarda ~15 s y esta menos de 2.
 */
export const VOLCANO_TYPES = [
  'Q8072', // volcán
  'Q169358', // estratovolcán
  'Q212057', // volcán en escudo
  'Q1197120', // volcán extinto
  'Q1330974', // volcán activo
  'Q1325302', // volcán dormido
  'Q674775', // volcán submarino
  'Q1200524', // complejo volcánico
  'Q534282', // domo de lava
  'Q1368970', // cono volcánico
  'Q1806785', // cono de escoria
  'Q332614', // supervolcán
  'Q159954', // caldera volcánica
]

/** Colores de los sismos según la profundidad del foco (km). */
export const DEPTH_COLORS: [number, string][] = [
  [0, '#ef4444'],
  [70, '#f97316'],
  [300, '#facc15'],
  [700, '#a78bfa'],
]
