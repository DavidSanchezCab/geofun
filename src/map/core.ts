// Controlador único del mapa. Los componentes de React le piden cosas (volar, marcar, cambiar de
// lente) a través de estas funciones; el mapa vive una sola vez durante toda la sesión.
import {
  Map as MLMap,
  type ExpressionSpecification,
  Marker,
  setWorkerUrl,
  type GeoJSONSource,
  type LngLatLike,
  type MapGeoJSONFeature,
  type MapMouseEvent,
  type StyleSpecification,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import type { FeatureCollection, GeoJSON } from 'geojson'
import { buildStyle, EMPTY, lensVisibility, LOW_ZOOM, lowZoomBackground, RELIEF_GEO, RELIEF_OCEAN, RELIEF_PHYSICAL, skyFor, WATER } from './style'
import type { Lens } from '../store'
import type { Theme } from '../lib/theme'
import { play } from '../lib/sound'
import { daylightPolygon, subsolarPoint } from '../lib/sun'
import { cachedJson, DAY } from '../lib/cache'
import { loadCountries, NE, type CountryIndex } from '../lib/geo'
import { gibsTiles, OCEAN_LAYERS } from '../data/ocean'
import { latestDate, oceanFeatures } from '../lib/ocean'
import { plateBoundaries, quakes, volcanoes } from '../lib/geology'
import { DEFAULT_QUAKE_FEED } from '../data/geology'

setWorkerUrl(workerUrl)

let map: MLMap | null = null
let style: StyleSpecification
let resolveReady: (m: MLMap) => void
const ready = new Promise<MLMap>((r) => (resolveReady = r))

const state = { lens: 'geografia' as Lens, labels: true, lean: false, oceanLayer: null as string | null, quakeFeed: DEFAULT_QUAKE_FEED, spinning: true, interacted: false }

export const mapReady = () => ready
export const getMap = () => map

export function createMap(container: HTMLElement): MLMap {
  if (map) return map
  style = buildStyle()
  // El mapa nace con las capas del lente inicial ya elegidas: si arrancara con todas prendidas,
  // en el primer cuadro pediría mosaicos de relieve, satélite y luces de noche que no se ven.
  const vis = lensVisibility(style, state.lens, { labels: state.labels })
  for (const layer of style.layers) {
    if (layer.id in vis) layer.layout = { ...layer.layout, visibility: vis[layer.id] ? 'visible' : 'none' } as typeof layer.layout
    if (layer.id === 'hillshade') layer.minzoom = shadeMinZoom(state.lens)
  }
  map = new MLMap({
    container,
    style,
    center: [-30, 5],
    zoom: 2.05,
    minZoom: 0.6,
    maxZoom: 17,
    attributionControl: { compact: true },
    canvasContextAttributes: { antialias: true },
    renderWorldCopies: true,
  })
  const m = map
  if (import.meta.env.DEV) Object.assign(window, { __map: m })
  m.on('error', (e) => console.warn('[mapa]', e.error?.message ?? e))
  m.on('load', () => {
    void loadBaseData()
    startSpin()
    resolveReady(m)
  })
  const stopOnInteraction = () => {
    state.interacted = true
    state.spinning = false
  }
  m.on('mousedown', stopOnInteraction)
  m.on('touchstart', stopOnInteraction)
  m.on('wheel', stopOnInteraction)
  m.on('mousemove', onMouseMove)
  m.on('mouseout', () => {
    lastMouse = null
    setHover(null)
  })
  // Cuando el mapa se mueve solo (vuela a un país, gira), lo que está bajo el puntero cambia: el nombre
  // de antes quedaba flotando sobre otro país. Se borra al empezar y se vuelve a mirar al terminar.
  m.on('movestart', (e) => {
    if (!e.originalEvent) setHover(null)
  })
  m.on('moveend', (e) => {
    if (!e.originalEvent && lastMouse) onMouseMove({ point: lastMouse } as MapMouseEvent)
  })
  m.on('click', (e) => clickHandler?.(e))
  return m
}

// ---------------------------------------------------------------------------
// Datos base

let countryIndex: CountryIndex | null = null

async function loadBaseData() {
  countryIndex = await loadCountries()
  setData('countries', countryIndex.fc)
  setData('country-labels', countryIndex.labels)
  cachedJson<FeatureCollection>(`${NE}/ne_50m_geography_marine_polys.geojson`, { ttl: 60 * DAY })
    .then((fc) => setData('marine', fc))
    .catch(() => {})
  // Lagos y ciudades para cuando el mapa está lejos (debajo de LOW_ZOOM no se piden mosaicos de OpenFreeMap)
  cachedJson<FeatureCollection>(`${NE}/ne_110m_lakes.geojson`, { ttl: 60 * DAY })
    .then((fc) => setData('lakes-low', fc))
    .catch(() => {})
  cachedJson<FeatureCollection>(`${NE}/ne_110m_populated_places.geojson`, { ttl: 60 * DAY })
    .then((fc) =>
      setData('places-low', {
        ...fc,
        features: fc.features.map((f) => ({
          ...f,
          properties: { name: f.properties?.NAME_ES ?? f.properties?.NAME, capital: f.properties?.ADM0CAP === 1, rank: f.properties?.SCALERANK },
        })),
      }),
    )
    .catch(() => {})
  updateDaylight()
  setInterval(updateDaylight, 60_000)
}

let oceanLoaded = false
async function loadOceanData() {
  if (oceanLoaded) return
  oceanLoaded = true
  try {
    setData('ocean-features', await oceanFeatures())
  } catch {
    oceanLoaded = false
  }
}

// Geología: placas y volcanes se bajan una vez; los sismos, cada vez que se entra al lente o se cambia
// el período (la caché los guarda 5 minutos, así que volver enseguida no vuelve a bajar nada).
let geologyLoaded = false
async function loadGeologyData() {
  void loadQuakes()
  if (geologyLoaded) return
  geologyLoaded = true
  // Cada capa aparece apenas llega: los volcanes (Wikidata) pueden tardar bastante más que el resto.
  const results = await Promise.allSettled([
    plateBoundaries().then((fc) => setData('plates', fc)),
    volcanoes().then((fc) => setData('volcanoes', fc)),
  ])
  if (results.some((r) => r.status === 'rejected')) geologyLoaded = false
}

async function loadQuakes() {
  const feed = state.quakeFeed
  try {
    const fc = await quakes(feed)
    if (state.quakeFeed === feed) setData('quakes', fc)
  } catch {
    // Sin conexión con el USGS: el mapa sigue con placas y volcanes.
  }
}

/** Período de sismos del lente Geología (último día, semana o mes). */
export function setQuakeFeed(id: string) {
  if (state.quakeFeed === id) return
  state.quakeFeed = id
  if (state.lens === 'geologia') void loadQuakes()
}

let physicalLoaded = false
async function loadPhysicalData() {
  if (physicalLoaded) return
  physicalLoaded = true
  const get = (name: string) => cachedJson<FeatureCollection>(`${NE}/${name}.geojson`, { ttl: 60 * DAY })
  await Promise.allSettled([
    get('ne_50m_geography_regions_polys').then((fc) => setData('regions', fc)),
    get('ne_50m_geography_regions_elevation_points').then((fc) => setData('peaks', fc)),
    get('ne_50m_geography_regions_points').then((fc) => setData('points', fc)),
    get('ne_50m_rivers_lake_centerlines').then((fc) => setData('rivers', fc)),
  ])
}

export function setData(source: string, data: GeoJSON | null) {
  const src = map?.getSource(source) as GeoJSONSource | undefined
  src?.setData((data ?? EMPTY) as GeoJSON)
}

// ---------------------------------------------------------------------------
// Lentes y capas

function applyVisibility() {
  if (!map) return
  const vis = lensVisibility(style, state.lens, { labels: state.labels })
  for (const layer of style.layers) {
    if (!(layer.id in vis) || !map.getLayer(layer.id)) continue
    // En el mapa liviano no se usa nada que baje mosaicos de OpenFreeMap ni del relieve
    const heavy = state.lean && (('source' in layer && layer.source === 'ofm') || layer.id === 'hillshade')
    map.setLayoutProperty(layer.id, 'visibility', vis[layer.id] && !heavy ? 'visible' : 'none')
  }
  // Lo que reemplaza al mapa base con el globo lejos, en el mapa liviano vale para cualquier zoom
  for (const id of LOW_ZOOM_LAYERS) {
    const layer = style.layers.find((l) => l.id === id)
    if (layer && map.getLayer(id)) map.setLayerZoomRange(id, layer.minzoom ?? 0, state.lean ? 24 : LOW_ZOOM)
  }
  if (map.getLayer('background')) map.setPaintProperty('background', 'background-color', backgroundFor(state.lens))
}

const LOW_ZOOM_LAYERS = ['land-low', 'lakes-low', 'capitals-low', 'city-labels-low']

/** En Geografía el relieve es un detalle: con el globo lejos no vale los ~100 KB por mosaico. */
const shadeMinZoom = (lens: Lens) => (lens === 'geografia' ? LOW_ZOOM : 0)

function backgroundFor(lens: Lens): string | ExpressionSpecification {
  if (state.lean && (lens === 'geografia' || lens === 'historia')) return WATER[lens]
  return BACKGROUND[lens]
}

/**
 * Mapa liviano para los juegos: cada pregunta vuela a otro lado del mundo y los mosaicos de
 * OpenFreeMap y del relieve costaban 3-4 MB por pregunta. Mientras se juega, el mapa se dibuja
 * solo con lo que ya está descargado: países, lagos y capitales de Natural Earth.
 */
export async function setLeanMap(on: boolean) {
  await ready
  state.lean = on
  applyVisibility()
}

const BACKGROUND: Record<Lens, string | ExpressionSpecification> = {
  geografia: lowZoomBackground('geografia'),
  fisico: '#5c9e5a',
  oceano: '#0b2a5a',
  geologia: '#0b1324',
  satelite: '#0b1220',
  noche: '#02040c',
  historia: lowZoomBackground('historia'),
}

export async function setLens(lens: Lens) {
  const m = await ready
  state.lens = lens
  m.setGlobalStateProperty('lens', lens)
  m.setPaintProperty('water', 'fill-color', lens === 'historia' ? WATER.historia : WATER.geografia)
  m.setPaintProperty('relief', 'color-relief-color', lens === 'oceano' ? RELIEF_OCEAN : lens === 'geologia' ? RELIEF_GEO : RELIEF_PHYSICAL)
  m.setPaintProperty('hillshade', 'hillshade-exaggeration', lens === 'geografia' ? 0.28 : lens === 'oceano' ? 0.6 : 0.5)
  m.setPaintProperty('hillshade', 'hillshade-shadow-color', lens === 'geografia' ? '#4b5563' : '#1b2433')
  m.setPaintProperty('hillshade', 'hillshade-highlight-color', lens === 'fisico' ? 'rgba(255,255,255,0.35)' : '#ffffff')
  m.setLayerZoomRange('hillshade', shadeMinZoom(lens), 24)
  if (lens === 'fisico') void loadPhysicalData()
  if (lens === 'oceano') void loadOceanData()
  if (lens === 'geologia') void loadGeologyData()
  applyVisibility()
  void applyOceanLayer()
  if (lens !== 'fisico' && lens !== 'satelite') setTerrain3d(false)
}

export async function setMapTheme(theme: Theme) {
  const m = await ready
  m.setSky(skyFor(theme))
}

export function setLabels(on: boolean) {
  state.labels = on
  applyVisibility()
}

/** Capa de datos de la NASA sobre el océano, con la fecha más reciente que tenga datos. */
export function setOceanLayer(id: string | null) {
  state.oceanLayer = id
  void applyOceanLayer()
}

let oceanOverlay: string | null = null

async function applyOceanLayer() {
  const m = await ready
  const want = state.lens === 'oceano' ? state.oceanLayer : null
  const layer = OCEAN_LAYERS.find((l) => l.id === want)
  const key = layer ? layer.id : null
  if (key === oceanOverlay) return
  if (m.getLayer('ocean-overlay')) m.removeLayer('ocean-overlay')
  if (m.getSource('ocean-overlay')) m.removeSource('ocean-overlay')
  oceanOverlay = key
  if (!layer) return
  const date = (await latestDate(layer)) ?? 'default'
  if (oceanOverlay !== key) return // el usuario cambió de capa mientras se buscaba la fecha
  m.addSource('ocean-overlay', {
    type: 'raster', tileSize: 256, maxzoom: layer.level, tiles: [gibsTiles(layer, date)],
    attribution: 'Datos del océano: NASA GIBS / Earthdata',
  })
  m.addLayer({ id: 'ocean-overlay', type: 'raster', source: 'ocean-overlay', paint: { 'raster-opacity': 0.9, 'raster-fade-duration': 300 } }, 'hillshade')
}

export async function setGlobe(on: boolean) {
  const m = await ready
  m.setProjection({ type: on ? 'globe' : 'mercator' })
}

export async function setTerrain3d(on: boolean) {
  const m = await ready
  if (on) {
    m.setTerrain({ source: 'dem-3d', exaggeration: 1.5 })
    if (m.getPitch() < 40) m.easeTo({ pitch: 60, duration: 1200 })
  } else {
    if (m.getTerrain()) m.setTerrain(null)
    if (m.getPitch() > 0) m.easeTo({ pitch: 0, duration: 800 })
  }
}

// ---------------------------------------------------------------------------
// Selección, foco y estados del juego

export async function selectCountry(id: string | null) {
  const m = await ready
  m.setGlobalStateProperty('selected', id ?? '')
}

export async function focusCountry(id: string | null) {
  const m = await ready
  m.setGlobalStateProperty('focus', id ?? '')
}

const stated = new Map<string, Set<string | number>>()

export function setFeatureFlag(source: string, id: string | number, key: string, value: unknown) {
  if (!map) return
  map.setFeatureState({ source, id }, { [key]: value })
  const set = stated.get(source) ?? new Set()
  set.add(id)
  stated.set(source, set)
}

export function clearFeatureFlags(source: string, key = 'quiz') {
  if (!map) return
  for (const id of stated.get(source) ?? []) map.removeFeatureState({ source, id }, key)
  stated.delete(source)
}

// ---------------------------------------------------------------------------
// Cámara

export async function flyTo(center: LngLatLike, zoom?: number, opts: { duration?: number; pitch?: number; sound?: boolean } = {}) {
  const m = await ready
  state.spinning = false
  if (opts.sound !== false) play('whoosh')
  m.flyTo({ center, zoom: zoom ?? Math.max(m.getZoom(), 4), duration: opts.duration ?? 2200, pitch: opts.pitch ?? m.getPitch(), essential: true })
}

export interface ScreenArea {
  top: number
  bottom: number
  left: number
  right: number
}

export async function fitBounds(
  bounds: [[number, number], [number, number]],
  opts: { maxZoom?: number; padding?: number; sound?: boolean; area?: ScreenArea; duration?: number } = {},
) {
  const m = await ready
  state.spinning = false
  if (opts.sound !== false) play('whoosh')
  const pad = opts.padding ?? 60
  // En escritorio el panel ocupa la derecha; en celular, la mitad de abajo. `area` dice el margen exacto.
  const desktop = window.innerWidth > 900
  const padding =
    opts.area ??
    (desktop
      ? { top: pad + 40, bottom: pad, left: pad, right: 420 }
      : { top: 70, bottom: Math.round(window.innerHeight * 0.55), left: 24, right: 24 })
  const cam = cameraFor(m, bounds, padding, opts.maxZoom ?? 6)
  m.flyTo({ ...cam, duration: opts.duration ?? 2000, essential: true })
}

/** Cámara que encuadra `bounds` dentro del área libre. En el globo, si algo muy ancho (EE. UU. con Alaska y
 * Hawái, Rusia) no entra en un área libre chica, MapLibre devuelve un zoom negativo y la cámara mira al polo
 * sur: en ese caso se achican los márgenes hasta que entre. */
function cameraFor(m: MLMap, bounds: [[number, number], [number, number]], padding: ScreenArea, maxZoom: number) {
  let p = padding
  for (let i = 0; i < 6; i++) {
    const cam = m.cameraForBounds(bounds, { padding: p, maxZoom })
    if (cam && (cam.zoom ?? 0) >= 1) return cam
    p = { top: p.top * 0.7, bottom: p.bottom * 0.7, left: p.left * 0.7, right: p.right * 0.7 }
  }
  return m.cameraForBounds(bounds, { padding: 0, maxZoom }) ?? { center: m.getCenter(), zoom: m.getZoom() }
}

export interface Camera {
  center: [number, number]
  zoom: number
  bearing: number
  pitch: number
}

export function getCamera(): Camera | null {
  if (!map) return null
  const c = map.getCenter()
  return { center: [c.lng, c.lat], zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() }
}

export async function setCamera(cam: Camera, duration = 800) {
  const m = await ready
  m.easeTo({ ...cam, duration, essential: true })
}

export async function resetView() {
  const m = await ready
  play('whoosh')
  m.flyTo({ center: [-30, 5], zoom: 2.05, pitch: 0, bearing: 0, duration: 2000 })
}

// ---------------------------------------------------------------------------
// Marcadores

let pulseMarker: Marker | null = null

export async function pulseAt(lngLat: [number, number] | null) {
  const m = await ready
  pulseMarker?.remove()
  pulseMarker = null
  if (!lngLat) return
  const el = document.createElement('div')
  el.className = 'geo-pulse'
  pulseMarker = new Marker({ element: el }).setLngLat(lngLat).addTo(m)
}

export interface Pin {
  coord: [number, number]
  label?: string
  color?: string
  r?: number
  id?: string
}

export function setPins(pins: Pin[]) {
  setData('pins', {
    type: 'FeatureCollection',
    features: pins.map((p, i) => ({
      type: 'Feature',
      id: i,
      properties: { label: p.label ?? '', color: p.color ?? '#fbbf24', r: p.r ?? 6, pid: p.id ?? String(i) },
      geometry: { type: 'Point', coordinates: p.coord },
    })),
  })
}

export function setQuizLine(a: [number, number] | null, b?: [number, number]) {
  setData(
    'quiz-line',
    a && b ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [a, b] } }] } : null,
  )
}

// ---------------------------------------------------------------------------
// Clics y hover

type ClickHandler = (e: MapMouseEvent) => void
let clickHandler: ClickHandler | null = null

export function onMapClick(handler: ClickHandler | null) {
  clickHandler = handler
  return () => {
    if (clickHandler === handler) clickHandler = null
  }
}

export function queryAt(point: { x: number; y: number }, layers: string[]): MapGeoJSONFeature[] {
  if (!map) return []
  const existing = layers.filter((l) => map!.getLayer(l) && map!.getLayoutProperty(l, 'visibility') !== 'none')
  if (!existing.length) return []
  return map.queryRenderedFeatures([point.x, point.y], { layers: existing })
}

/** Igual que queryAt pero con un margen en píxeles (para tocar puntos y líneas finas). */
export function queryBox(point: { x: number; y: number }, layers: string[], pad = 8): MapGeoJSONFeature[] {
  if (!map) return []
  const existing = layers.filter((l) => map!.getLayer(l) && map!.getLayoutProperty(l, 'visibility') !== 'none')
  if (!existing.length) return []
  return map.queryRenderedFeatures([[point.x - pad, point.y - pad], [point.x + pad, point.y + pad]], { layers: existing })
}

const HOVER_LAYERS = ['admin2-hit', 'admin1-fill', 'hist-fill', 'countries-hit', 'regions-hit', 'marine-hit']
const HOVER_SOURCE: Record<string, string> = {
  'admin2-hit': 'admin2',
  'admin1-fill': 'admin1', 'hist-fill': 'hist', 'countries-hit': 'countries', 'regions-hit': 'regions', 'marine-hit': 'marine',
}
let hovered: { source: string; id: string | number } | null = null
let hoverListener: ((info: { name: string; x: number; y: number } | null) => void) | null = null
let hoverLayers = HOVER_LAYERS
let tooltipsOn = true

export function onHoverName(fn: typeof hoverListener) {
  hoverListener = fn
}

/** En los juegos se limita qué se resalta al pasar el mouse (y no se muestran nombres). */
export function setHoverMode(layers: string[] | null, tooltips = true) {
  hoverLayers = layers ?? HOVER_LAYERS
  tooltipsOn = tooltips
  setHover(null)
}

function setHover(next: { source: string; id: string | number } | null) {
  if (!map) return
  if (hovered && (!next || hovered.source !== next.source || hovered.id !== next.id)) {
    map.setFeatureState(hovered, { hover: false })
  }
  if (next) map.setFeatureState(next, { hover: true })
  hovered = next
  map.getCanvas().style.cursor = next ? 'pointer' : ''
  if (!next) hoverListener?.(null)
}

let lastMouse: { x: number; y: number } | null = null

function onMouseMove(e: MapMouseEvent) {
  if (!map) return
  lastMouse = e.point
  // En Historia importa el estado de esa época, no el país actual.
  const layers = state.lens === 'historia' && hoverLayers === HOVER_LAYERS ? ['hist-fill'] : hoverLayers
  const feats = queryAt(e.point, layers)
  const f = feats[0]
  if (!f || f.id === undefined) {
    setHover(null)
    return
  }
  const source = HOVER_SOURCE[f.layer.id] ?? f.source
  setHover({ source, id: f.id })
  if (!tooltipsOn || !hoverListener) return
  const p = f.properties as Record<string, unknown>
  const name = (p.nameEs ?? p.NAME_ES ?? p.name_es ?? p.name ?? p.NAME ?? '') as string
  hoverListener(name ? { name, x: e.point.x, y: e.point.y } : null)
}

// ---------------------------------------------------------------------------
// Giro del globo cuando nadie lo toca

function startSpin() {
  if (!map) return
  const m = map
  const step = () => {
    if (!state.spinning || m.isMoving() || m.getZoom() > 3) return
    const c = m.getCenter()
    m.easeTo({ center: [c.lng + 6, c.lat], duration: 1000, easing: (t) => t })
  }
  m.on('moveend', step)
  step()
}

// ---------------------------------------------------------------------------
// Día y noche

let sunMarker: Marker | null = null

export function updateDaylight() {
  if (!map) return
  setData('daylight', { type: 'FeatureCollection', features: [daylightPolygon()] })
  const el = sunMarker?.getElement() ?? Object.assign(document.createElement('div'), { textContent: '☀️', title: 'El Sol está justo encima de este punto' })
  el.style.fontSize = '26px'
  el.style.filter = 'drop-shadow(0 0 10px rgba(251,191,36,0.9))'
  el.style.display = state.lens === 'noche' ? 'block' : 'none'
  if (!sunMarker) sunMarker = new Marker({ element: el }).setLngLat(subsolarPoint()).addTo(map)
  else sunMarker.setLngLat(subsolarPoint())
}

export function showSun(on: boolean) {
  const el = sunMarker?.getElement()
  if (el) el.style.display = on ? 'block' : 'none'
}

// ---------------------------------------------------------------------------
// Escala

export function scaleInfo(): { kmPerCm: number; ratio: number } | null {
  if (!map) return null
  const lat = map.getCenter().lat
  const metersPerPx = (40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** map.getZoom())
  const pxPerCm = 96 / 2.54
  return { kmPerCm: (metersPerPx * pxPerCm) / 1000, ratio: metersPerPx / (0.0254 / 96) }
}
