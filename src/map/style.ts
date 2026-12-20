// Estilo del mapa: un solo estilo con todas las fuentes y capas. Cada "lente" (geografía, físico,
// océano, satélite, noche, historia) prende y apaga capas en vez de recargar el mapa entero.
import type { ExpressionSpecification, LayerSpecification, SkySpecification, StyleSpecification } from 'maplibre-gl'
import type { FeatureCollection } from 'geojson'
import type { Lens } from '../store'
import type { Theme } from '../lib/theme'
import { DEPTH_COLORS } from '../data/geology'

export const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }

const NAME_ES: ExpressionSpecification = ['coalesce', ['get', 'name:es'], ['get', 'name:latin'], ['get', 'name']]
const FONT = ['Noto Sans Regular']
const FONT_BOLD = ['Noto Sans Bold']
const FONT_ITALIC = ['Noto Sans Italic']

export const COUNTRY_COLORS = ['#f4b860', '#93d3b4', '#c3b5f7', '#f59f8b', '#f2a7c8', '#f6dc6b', '#b7dc8f']
export const OCEAN = '#1d4e89'

// Ahorro de datos: los mosaicos de OpenFreeMap entre los zooms 2 y 3 pesan 300-850 KB cada uno
// (el globo gira y los vuelos del juego pasan por ahí), y a esa escala solo aportaban el agua y
// las capitales. Debajo de LOW_ZOOM no se piden: el mar es el fondo, la tierra la pintan los
// países de Natural Earth (que ya están cargados) y los lagos y capitales salen de archivos chicos.
export const LOW_ZOOM = 4
export const LAND = { geografia: '#efe9dc', historia: '#efe6cf' }
export const WATER = { geografia: OCEAN, historia: '#a9c4d4' }
/** Fondo de un lente con mapa base vectorial: agua debajo de LOW_ZOOM y tierra desde ahí. */
export const lowZoomBackground = (lens: 'geografia' | 'historia'): ExpressionSpecification => ['step', ['zoom'], WATER[lens], LOW_ZOOM, LAND[lens]]
const BY_LENS = (geografia: string, historia: string): ExpressionSpecification => ['match', ['global-state', 'lens'], 'historia', historia, geografia]

const ALL: Lens[] = ['geografia', 'fisico', 'oceano', 'geologia', 'satelite', 'noche', 'historia']

// Rampas de color por altura (metros). El terreno de AWS incluye batimetría (valores negativos).
export const RELIEF_PHYSICAL: ExpressionSpecification = [
  'interpolate', ['linear'], ['elevation'],
  -11000, '#071a3d', -6000, '#0d2f6b', -4000, '#1a4a91', -2000, '#2a6bb8', -200, '#58a0dc', -10, '#9cd3f2',
  0, '#5c9e5a', 150, '#79b26a', 400, '#a9c97f', 800, '#d9d499', 1500, '#d1b077', 2500, '#b8875a',
  3500, '#9a6b4f', 4500, '#a99a90', 5500, '#eeeae6', 7000, '#ffffff',
]
export const RELIEF_OCEAN: ExpressionSpecification = [
  'interpolate', ['linear'], ['elevation'],
  -11000, '#020b24', -8000, '#06184a', -6000, '#0a2a6e', -5000, '#0d3a8c', -4000, '#1552a8', -3000, '#1f6dc0',
  -2000, '#2f88d1', -1000, '#4aa3de', -200, '#78c2ea', -50, '#a8dcf3', -1, '#cdebf7',
  0, '#cfc8b8', 1000, '#b5ab97', 3000, '#958a75', 6000, '#e9e6df',
]

// Geología: relieve en grises y azules apagados, para que resalten sismos, placas y volcanes.
export const RELIEF_GEO: ExpressionSpecification = [
  'interpolate', ['linear'], ['elevation'],
  -11000, '#0b1324', -6000, '#132038', -3000, '#1c2d4a', -200, '#2c4266', -1, '#3b5378',
  0, '#4b4f55', 500, '#5d6066', 1500, '#74767a', 3000, '#8f8f90', 5500, '#c9c9c9',
]

type Meta = { lenses: Lens[]; label?: boolean }
type GeoLayer = LayerSpecification & { metadata: Meta }

function L(layer: LayerSpecification, lenses: Lens[], label = false): GeoLayer {
  return { ...layer, metadata: { lenses, label } } as GeoLayer
}

const countryFill: ExpressionSpecification = [
  'case',
  ['==', ['feature-state', 'quiz'], 'ok'], '#22c55e',
  ['==', ['feature-state', 'quiz'], 'bad'], '#ef4444',
  ['==', ['feature-state', 'quiz'], 'target'], '#fbbf24',
  ['match', ['get', 'color'],
    1, COUNTRY_COLORS[0], 2, COUNTRY_COLORS[1], 3, COUNTRY_COLORS[2], 4, COUNTRY_COLORS[3],
    5, COUNTRY_COLORS[4], 6, COUNTRY_COLORS[5], COUNTRY_COLORS[6]],
]

/** Cielo que se ve sobre el horizonte al inclinar el mapa: de noche con el tema oscuro, de día con el claro. */
export function skyFor(theme: Theme): SkySpecification {
  return {
    'sky-color': theme === 'light' ? '#9cc4ee' : '#081538',
    'horizon-color': theme === 'light' ? '#e8f1fb' : '#3b6db3',
    'sky-horizon-blend': 0.6,
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 4, 0.8, 7, 0],
  }
}

export function buildStyle(): StyleSpecification {
  const layers: GeoLayer[] = [
    L({ id: 'background', type: 'background', paint: { 'background-color': lowZoomBackground('geografia') } }, ALL),

    // ---- Bases raster
    L({ id: 'sat', type: 'raster', source: 'sat', paint: { 'raster-fade-duration': 200 } }, ['satelite']),
    L({ id: 'night-lights', type: 'raster', source: 'night', paint: { 'raster-brightness-max': 1, 'raster-saturation': 0.2 } }, ['noche']),
    L({ id: 'relief', type: 'color-relief', source: 'dem', paint: { 'color-relief-color': RELIEF_PHYSICAL } }, ['fisico', 'oceano', 'geologia']),

    // ---- Agua y tierra (vectorial de OpenFreeMap)
    L({ id: 'water', type: 'fill', source: 'ofm', 'source-layer': 'water', paint: { 'fill-color': OCEAN } }, ['historia']),
    L({ id: 'land-low', type: 'fill', source: 'countries', maxzoom: LOW_ZOOM, paint: { 'fill-color': BY_LENS(LAND.geografia, LAND.historia) } }, ['geografia', 'historia']),
    L({
      id: 'countries-fill', type: 'fill', source: 'countries',
      paint: {
        'fill-color': countryFill,
        'fill-opacity': ['interpolate', ['linear'], ['zoom'],
          5, ['case', ['==', ['global-state', 'focus'], ''], 0.95, ['==', ['get', 'id'], ['global-state', 'focus']], 0.95, 0.45],
          10, ['case', ['==', ['global-state', 'focus'], ''], 0.4, ['==', ['get', 'id'], ['global-state', 'focus']], 0.4, 0.2]],
      },
    }, ['geografia']),
    L({
      id: 'glacier', type: 'fill', source: 'ofm', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'ice'],
      paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.75 },
    }, ['fisico']),
    L({
      id: 'hillshade', type: 'hillshade', source: 'dem-shade',
      paint: {
        'hillshade-method': 'multidirectional',
        'hillshade-exaggeration': 0.55,
        'hillshade-shadow-color': '#1b2433',
        'hillshade-highlight-color': '#ffffff',
      },
    }, ['geografia', 'fisico', 'oceano', 'geologia']),

    L({ id: 'water-over', type: 'fill', source: 'ofm', 'source-layer': 'water', paint: { 'fill-color': OCEAN } }, ['geografia']),
    L({ id: 'lakes-low', type: 'fill', source: 'lakes-low', maxzoom: LOW_ZOOM, paint: { 'fill-color': BY_LENS(WATER.geografia, WATER.historia) } }, ['geografia', 'historia']),

    // ---- Historia
    L({
      id: 'hist-fill', type: 'fill', source: 'hist',
      paint: { 'fill-color': ['get', 'c'], 'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.95, 0.78] },
    }, ['historia']),
    L({ id: 'hist-line', type: 'line', source: 'hist', paint: { 'line-color': '#5b4636', 'line-width': 0.8, 'line-opacity': 0.7 } }, ['historia']),

    // ---- Provincias / estados del país elegido
    L({
      id: 'admin1-fill', type: 'fill', source: 'admin1',
      paint: {
        'fill-color': ['get', 'c'],
        'fill-opacity': ['interpolate', ['linear'], ['zoom'],
          6, ['case', ['==', ['feature-state', 'quiz'], 'ok'], 0.95, ['==', ['feature-state', 'quiz'], 'bad'], 0.95, ['boolean', ['feature-state', 'hover'], false], 0.95, 0.82],
          10, ['case', ['boolean', ['feature-state', 'hover'], false], 0.5, 0.3]],
      },
    }, ['geografia']),
    L({ id: 'admin1-quiz', type: 'fill', source: 'admin1', paint: {
      'fill-color': ['case', ['==', ['feature-state', 'quiz'], 'ok'], '#22c55e', '#ef4444'],
      'fill-opacity': ['case', ['==', ['feature-state', 'quiz'], 'ok'], 0.9, ['==', ['feature-state', 'quiz'], 'bad'], 0.9, 0],
    } }, ['geografia', 'satelite', 'fisico']),
    L({ id: 'admin1-line', type: 'line', source: 'admin1', paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.6, 8, 2] } }, ['geografia', 'satelite', 'fisico', 'noche']),

    L({ id: 'admin2-hit', type: 'fill', source: 'admin2', paint: { 'fill-color': '#ffffff', 'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.3, 0] } }, ['geografia', 'satelite', 'fisico']),
    L({ id: 'admin2-line', type: 'line', source: 'admin2', paint: { 'line-color': '#1f2937', 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.4, 9, 1.2], 'line-opacity': 0.55, 'line-dasharray': [3, 2] } }, ['geografia', 'satelite', 'fisico']),

    // ---- Ríos
    L({
      id: 'rivers-ne', type: 'line', source: 'rivers', maxzoom: 6,
      paint: { 'line-color': '#2f7fd1', 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.6, 6, 1.6], 'line-opacity': 0.9 },
    }, ['fisico']),
    L({
      id: 'waterway', type: 'line', source: 'ofm', 'source-layer': 'waterway', minzoom: 5,
      filter: ['match', ['get', 'class'], ['river', 'canal'], true, false],
      paint: { 'line-color': ['match', ['global-state', 'lens'], 'fisico', '#2f7fd1', OCEAN], 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.8, 12, 3] },
    }, ['geografia', 'fisico']),

    // ---- Límites
    L({
      id: 'boundary-4', type: 'line', source: 'ofm', 'source-layer': 'boundary', minzoom: 4,
      filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
      paint: { 'line-color': ['match', ['global-state', 'lens'], 'satelite', '#fde68a', '#5b6478'], 'line-width': 0.8, 'line-dasharray': [2, 2], 'line-opacity': 0.7 },
    }, ['geografia', 'satelite']),
    L({
      id: 'countries-line', type: 'line', source: 'countries', maxzoom: 5.5,
      paint: {
        'line-color': ['match', ['global-state', 'lens'], 'satelite', '#fde68a', 'noche', '#64748b', 'fisico', '#3f3f46', 'oceano', '#475569', '#ffffff'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.5, 5, 1.4],
        'line-opacity': ['match', ['global-state', 'lens'], 'fisico', 0.45, 'oceano', 0.5, 'noche', 0.6, 0.9],
      },
    }, ['geografia', 'fisico', 'oceano', 'geologia', 'satelite', 'noche']),
    L({
      id: 'boundary-2', type: 'line', source: 'ofm', 'source-layer': 'boundary', minzoom: 5.5,
      filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
      paint: {
        'line-color': ['match', ['global-state', 'lens'], 'satelite', '#fde68a', 'noche', '#64748b', 'geografia', '#ffffff', '#3f3f46'],
        'line-width': 1.6,
      },
    }, ['geografia', 'fisico', 'oceano', 'geologia', 'satelite', 'noche']),
    L({
      id: 'roads', type: 'line', source: 'ofm', 'source-layer': 'transportation', minzoom: 6,
      filter: ['match', ['get', 'class'], ['motorway', 'trunk'], true, false],
      paint: { 'line-color': '#ffffff', 'line-opacity': 0.55, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.5, 12, 2.5] },
    }, ['geografia']),

    // ---- Selección y foco
    L({
      id: 'countries-hover', type: 'fill', source: 'countries',
      paint: { 'fill-color': '#ffffff', 'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.28, 0] },
    }, ['geografia', 'satelite', 'noche', 'fisico', 'oceano', 'geologia']),
    L({
      id: 'countries-selected-glow', type: 'line', source: 'countries',
      paint: {
        'line-color': '#fbbf24', 'line-width': 9, 'line-blur': 6,
        'line-opacity': ['case', ['==', ['get', 'id'], ['global-state', 'selected']], 0.8, 0],
      },
    }, ['geografia', 'fisico', 'oceano', 'geologia', 'satelite', 'noche', 'historia']),
    L({
      id: 'countries-selected', type: 'line', source: 'countries',
      paint: {
        'line-color': '#fde68a', 'line-width': 2.4,
        'line-opacity': ['case', ['==', ['get', 'id'], ['global-state', 'selected']], 1, 0],
      },
    }, ['geografia', 'fisico', 'oceano', 'geologia', 'satelite', 'noche', 'historia']),
    L({ id: 'marine-hit', type: 'fill', source: 'marine', paint: { 'fill-color': '#38bdf8', 'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.18, ['==', ['feature-state', 'quiz'], 'ok'], 0.6, ['==', ['feature-state', 'quiz'], 'bad'], 0.6, 0] } }, ALL),
    L({ id: 'regions-hit', type: 'fill', source: 'regions', paint: { 'fill-color': '#fbbf24', 'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.25, 0] } }, ['fisico']),
    L({ id: 'daylight', type: 'fill', source: 'daylight', paint: { 'fill-color': '#fde68a', 'fill-opacity': 0.13 } }, ['noche']),
    L({ id: 'terminator', type: 'line', source: 'daylight', paint: { 'line-color': '#fbbf24', 'line-width': 1.5, 'line-opacity': 0.8, 'line-dasharray': [3, 2] } }, ['noche']),
    L({ id: 'countries-hit', type: 'fill', source: 'countries', paint: { 'fill-color': '#000000', 'fill-opacity': 0 } }, ALL),

    // ---- Etiquetas
    L({
      id: 'marine-labels', type: 'symbol', source: 'marine',
      filter: ['<=', ['get', 'scalerank'], 4],
      layout: {
        'text-field': ['get', 'name_es'], 'text-font': FONT_ITALIC, 'text-letter-spacing': 0.12,
        'text-size': ['interpolate', ['linear'], ['zoom'], 1, ['match', ['get', 'featurecla'], 'ocean', 13, 10], 5, ['match', ['get', 'featurecla'], 'ocean', 18, 13]],
        'text-max-width': 8,
      },
      paint: {
        'text-color': ['match', ['global-state', 'lens'], 'fisico', '#e0f2fe', 'oceano', '#f0f9ff', '#bfdbfe'],
        'text-halo-color': ['match', ['global-state', 'lens'], 'oceano', '#0b2a5a', 'fisico', '#0b2a5a', '#173f6f'],
        'text-halo-width': 1,
      },
    }, ['geografia', 'fisico', 'oceano', 'geologia', 'historia'], true),
    L({
      id: 'regions-labels', type: 'symbol', source: 'regions',
      filter: ['!', ['match', ['get', 'FEATURECLA'], ['Continent', 'Geoarea', 'Island group', 'Island'], true, false]],
      layout: {
        'text-field': ['upcase', ['coalesce', ['get', 'NAME_ES'], ['get', 'NAME']]], 'text-font': FONT_BOLD, 'text-letter-spacing': 0.18,
        'text-size': ['interpolate', ['linear'], ['zoom'], 1, 9, 5, 13], 'text-max-width': 7,
      },
      paint: { 'text-color': '#4a2f12', 'text-halo-color': 'rgba(255,248,230,0.85)', 'text-halo-width': 1.4 },
    }, ['fisico'], true),
    L({
      id: 'peaks', type: 'symbol', source: 'peaks',
      layout: {
        'text-field': ['format', '▲ ', {}, ['coalesce', ['get', 'name_es'], ['get', 'name']], {}, '\n', {}, ['concat', ['to-string', ['get', 'elevation']], ' m'], { 'font-scale': 0.8 }],
        'text-font': FONT_BOLD, 'text-size': 11, 'text-anchor': 'top',
      },
      paint: { 'text-color': '#3b2412', 'text-halo-color': '#fff7ed', 'text-halo-width': 1.4 },
    }, ['fisico'], true),
    L({
      id: 'capes', type: 'symbol', source: 'points',
      layout: { 'text-field': ['coalesce', ['get', 'name_es'], ['get', 'name']], 'text-font': FONT_ITALIC, 'text-size': 10.5, 'text-anchor': 'left', 'text-offset': [0.6, 0] },
      paint: { 'text-color': '#0c4a6e', 'text-halo-color': '#f0f9ff', 'text-halo-width': 1.2 },
    }, ['fisico'], true),
    L({
      id: 'ocean-features', type: 'circle', source: 'ocean-features',
      paint: { 'circle-radius': 4.5, 'circle-color': '#22d3ee', 'circle-stroke-color': '#082f49', 'circle-stroke-width': 1.5 },
    }, ['oceano'], true),
    L({
      id: 'ocean-features-labels', type: 'symbol', source: 'ocean-features',
      layout: { 'text-field': ['get', 'label'], 'text-font': FONT_ITALIC, 'text-size': ['interpolate', ['linear'], ['zoom'], 1, 10, 5, 13], 'text-max-width': 9, 'text-anchor': 'top', 'text-offset': [0, 0.7] },
      paint: { 'text-color': '#e0f2fe', 'text-halo-color': '#082f6b', 'text-halo-width': 1.3 },
    }, ['oceano'], true),

    // ---- Geología: placas, volcanes y sismos
    L({
      id: 'plates', type: 'line', source: 'plates',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['case', ['get', 'subduction'], '#fb7185', '#fdba74'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 1, ['case', ['get', 'subduction'], 2, 1.2], 6, ['case', ['get', 'subduction'], 4, 2.5]],
        'line-opacity': 0.85,
      },
    }, ['geologia']),
    L({
      id: 'volcanoes', type: 'symbol', source: 'volcanoes',
      layout: {
        'text-field': ['step', ['zoom'], '▲', 3.5, ['format', '▲\n', {}, ['get', 'label'], { 'font-scale': 0.85 }]],
        'text-font': FONT_BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 1, 9, 6, 14], 'text-max-width': 8,
        'text-allow-overlap': ['step', ['zoom'], true, 3.5, false], 'text-anchor': 'top', 'text-offset': [0, -0.5],
      },
      paint: { 'text-color': '#fde68a', 'text-halo-color': '#3b1d0a', 'text-halo-width': 1.3 },
    }, ['geologia']),
    L({
      id: 'quakes', type: 'circle', source: 'quakes',
      layout: { 'circle-sort-key': ['get', 'mag'] },
      paint: {
        'circle-radius': ['interpolate', ['exponential', 1.6], ['get', 'mag'], 2.5, 2.5, 5, 7, 7, 16, 9, 30],
        'circle-color': ['interpolate', ['linear'], ['get', 'depth'], ...DEPTH_COLORS.flat()] as unknown as ExpressionSpecification,
        'circle-opacity': 0.75,
        'circle-stroke-color': '#0f172a',
        'circle-stroke-width': 1,
      },
    }, ['geologia']),
    L({
      id: 'quakes-labels', type: 'symbol', source: 'quakes', filter: ['>=', ['get', 'mag'], 5],
      layout: { 'text-field': ['get', 'label'], 'text-font': FONT_BOLD, 'text-size': 11, 'symbol-sort-key': ['-', 0, ['get', 'mag']] },
      paint: { 'text-color': '#ffffff', 'text-halo-color': '#0f172a', 'text-halo-width': 1.4 },
    }, ['geologia'], true),
    L({
      id: 'hist-labels', type: 'symbol', source: 'hist-labels',
      layout: {
        'text-field': ['get', 'name'], 'text-font': FONT_BOLD, 'symbol-sort-key': ['-', ['get', 'area']],
        'text-size': ['interpolate', ['linear'], ['zoom'], 1, 9, 4, 13], 'text-max-width': 7,
      },
      paint: { 'text-color': '#3b2a1a', 'text-halo-color': 'rgba(255,250,235,0.9)', 'text-halo-width': 1.3 },
    }, ['historia'], true),
    L({
      id: 'state-labels', type: 'symbol', source: 'ofm', 'source-layer': 'place', minzoom: 4.5,
      filter: ['==', ['get', 'class'], 'state'],
      layout: { 'text-field': NAME_ES, 'text-font': FONT_ITALIC, 'text-size': 11, 'text-transform': 'uppercase', 'text-letter-spacing': 0.1, 'text-max-width': 8 },
      paint: {
        'text-color': ['match', ['global-state', 'lens'], 'satelite', '#fef3c7', 'noche', '#cbd5e1', '#4b5563'],
        'text-halo-color': ['match', ['global-state', 'lens'], 'satelite', '#1f2937', 'noche', '#0f172a', 'rgba(255,255,255,0.8)'],
        'text-halo-width': 1,
      },
    }, ['geografia', 'satelite'], true),
    L({
      id: 'admin1-capitals', type: 'circle', source: 'admin1-capitals',
      paint: { 'circle-radius': 4.5, 'circle-color': '#ef4444', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.8 },
    }, ['geografia', 'satelite', 'fisico'], true),
    L({
      id: 'admin1-capitals-labels', type: 'symbol', source: 'admin1-capitals',
      layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 0.6] },
      paint: { 'text-color': '#7f1d1d', 'text-halo-color': '#ffffff', 'text-halo-width': 1.4 },
    }, ['geografia', 'satelite', 'fisico'], true),
    L({
      id: 'capitals-low', type: 'circle', source: 'places-low', minzoom: 2.5, maxzoom: LOW_ZOOM, filter: ['==', ['get', 'capital'], true],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 2.5, 2.5, 8, 5],
        'circle-color': ['match', ['global-state', 'lens'], 'noche', '#fde68a', '#ffffff'],
        'circle-stroke-color': '#111827', 'circle-stroke-width': 1.5,
      },
    }, ['geografia', 'satelite', 'noche'], true),
    L({
      id: 'city-labels-low', type: 'symbol', source: 'places-low', minzoom: 3, maxzoom: LOW_ZOOM,
      layout: {
        'text-field': ['get', 'name'], 'text-font': ['case', ['get', 'capital'], ['literal', FONT_BOLD], ['literal', FONT]],
        'text-size': ['case', ['get', 'capital'], 11.5, 10],
        'text-anchor': 'bottom', 'text-offset': [0, -0.4], 'symbol-sort-key': ['get', 'rank'],
      },
      paint: {
        'text-color': ['match', ['global-state', 'lens'], 'satelite', '#ffffff', 'noche', '#fef3c7', '#111827'],
        'text-halo-color': ['match', ['global-state', 'lens'], 'satelite', '#111827', 'noche', '#0f172a', 'rgba(255,255,255,0.9)'],
        'text-halo-width': 1.4,
      },
    }, ['geografia', 'satelite', 'noche', 'fisico'], true),
    L({
      id: 'capitals', type: 'circle', source: 'ofm', 'source-layer': 'place', minzoom: 2.5,
      filter: ['all', ['==', ['get', 'class'], 'city'], ['==', ['get', 'capital'], 2]],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 2.5, 2.5, 8, 5],
        'circle-color': ['match', ['global-state', 'lens'], 'noche', '#fde68a', '#ffffff'],
        'circle-stroke-color': '#111827', 'circle-stroke-width': 1.5,
      },
    }, ['geografia', 'satelite', 'noche'], true),
    L({
      id: 'city-labels', type: 'symbol', source: 'ofm', 'source-layer': 'place', minzoom: 3,
      filter: ['match', ['get', 'class'], ['city', 'town'], true, false],
      layout: {
        'text-field': NAME_ES, 'text-font': ['case', ['==', ['get', 'capital'], 2], ['literal', FONT_BOLD], ['literal', FONT]],
        'text-size': ['interpolate', ['linear'], ['zoom'], 3, ['case', ['==', ['get', 'capital'], 2], 11.5, 10], 10, ['case', ['==', ['get', 'class'], 'city'], 16, 12]],
        'text-anchor': 'bottom', 'text-offset': [0, -0.4], 'symbol-sort-key': ['get', 'rank'],
      },
      paint: {
        'text-color': ['match', ['global-state', 'lens'], 'satelite', '#ffffff', 'noche', '#fef3c7', '#111827'],
        'text-halo-color': ['match', ['global-state', 'lens'], 'satelite', '#111827', 'noche', '#0f172a', 'rgba(255,255,255,0.9)'],
        'text-halo-width': 1.4,
      },
    }, ['geografia', 'satelite', 'noche', 'fisico'], true),
    L({
      id: 'country-labels', type: 'symbol', source: 'country-labels', maxzoom: 7, filter: ['>=', ['get', 'pop'], 1500000],
      layout: {
        'text-field': ['get', 'name'], 'text-font': FONT_BOLD, 'text-max-width': 7,
        'text-size': ['interpolate', ['linear'], ['zoom'], 1, ['case', ['>', ['get', 'pop'], 40000000], 11, 9], 4, ['case', ['>', ['get', 'pop'], 40000000], 17, 13]],
        'symbol-sort-key': ['-', 0, ['get', 'pop']],
      },
      paint: {
        'text-color': ['match', ['global-state', 'lens'], 'satelite', '#ffffff', 'noche', '#e2e8f0', '#1f2937'],
        'text-halo-color': ['match', ['global-state', 'lens'], 'satelite', '#111827', 'noche', '#0f172a', 'rgba(255,255,255,0.85)'],
        'text-halo-width': 1.5,
      },
    }, ['geografia', 'satelite', 'noche', 'fisico', 'oceano', 'geologia'], true),

    L({
      id: 'country-labels-small', type: 'symbol', source: 'country-labels', minzoom: 3.2, maxzoom: 7, filter: ['<', ['get', 'pop'], 1500000],
      layout: {
        'text-field': ['get', 'name'], 'text-font': FONT_BOLD, 'text-max-width': 7,
        'text-size': ['interpolate', ['linear'], ['zoom'], 1, ['case', ['>', ['get', 'pop'], 40000000], 11, 9], 4, ['case', ['>', ['get', 'pop'], 40000000], 17, 13]],
        'symbol-sort-key': ['-', 0, ['get', 'pop']],
      },
      paint: {
        'text-color': ['match', ['global-state', 'lens'], 'satelite', '#ffffff', 'noche', '#e2e8f0', '#1f2937'],
        'text-halo-color': ['match', ['global-state', 'lens'], 'satelite', '#111827', 'noche', '#0f172a', 'rgba(255,255,255,0.85)'],
        'text-halo-width': 1.5,
      },
    }, ['geografia', 'satelite', 'noche', 'fisico', 'oceano', 'geologia'], true),

    L({
      id: 'admin1-labels', type: 'symbol', source: 'admin1-labels',
      layout: { 'text-field': ['get', 'name'], 'text-font': FONT_BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 2, 9, 7, 13], 'text-max-width': 7 },
      paint: { 'text-color': '#1f2937', 'text-halo-color': 'rgba(255,255,255,0.9)', 'text-halo-width': 1.4 },
    }, ['geografia', 'satelite', 'fisico'], true),
    L({
      id: 'admin2-labels', type: 'symbol', source: 'admin2-labels', minzoom: 5,
      layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 9, 9, 12], 'text-max-width': 6 },
      paint: { 'text-color': '#374151', 'text-halo-color': 'rgba(255,255,255,0.85)', 'text-halo-width': 1.2 },
    }, ['geografia', 'satelite', 'fisico'], true),

    // ---- Marcadores y juego (siempre arriba)
    L({
      id: 'pins', type: 'circle', source: 'pins',
      paint: {
        'circle-radius': ['coalesce', ['get', 'r'], 6], 'circle-color': ['coalesce', ['get', 'color'], '#fbbf24'],
        'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2,
      },
    }, ALL),
    L({
      id: 'pins-labels', type: 'symbol', source: 'pins',
      layout: {
        'text-field': ['coalesce', ['get', 'label'], ''], 'text-font': FONT_BOLD, 'text-size': 12, 'text-anchor': 'top',
        'text-offset': [0, 0.8], 'text-max-width': 10, 'text-allow-overlap': false,
      },
      paint: { 'text-color': '#ffffff', 'text-halo-color': '#0b1220', 'text-halo-width': 1.6 },
    }, ALL),
    L({
      id: 'quiz-line', type: 'line', source: 'quiz-line',
      paint: { 'line-color': '#fbbf24', 'line-width': 2.5, 'line-dasharray': [2, 1.5] },
    }, ALL),
  ]

  return {
    version: 8,
    name: 'geofun',
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    state: {
      lens: { default: 'geografia' },
      focus: { default: '' },
      selected: { default: '' },
    },
    projection: { type: 'globe' },
    sky: skyFor('dark'),
    sources: {
      ofm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', minzoom: LOW_ZOOM, attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
      sat: {
        type: 'raster', tileSize: 256, maxzoom: 19,
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        attribution: 'Imágenes © Esri, Maxar, Earthstar Geographics',
      },
      night: {
        type: 'raster', tileSize: 256, maxzoom: 8,
        tiles: ['https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_CityLights_2012/default/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg'],
        attribution: 'Luces nocturnas © NASA Earth Observatory (GIBS)',
      },
      dem: {
        type: 'raster-dem', encoding: 'terrarium', tileSize: 256, maxzoom: 12,
        tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
        attribution: 'Relieve: Mapzen / AWS Terrain Tiles',
      },
      'dem-shade': {
        type: 'raster-dem', encoding: 'terrarium', tileSize: 256, maxzoom: 12,
        tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
      },
      'dem-3d': {
        type: 'raster-dem', encoding: 'terrarium', tileSize: 256, maxzoom: 13,
        tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
      },
      countries: { type: 'geojson', data: EMPTY, promoteId: 'id', attribution: 'Natural Earth' },
      'lakes-low': { type: 'geojson', data: EMPTY },
      'places-low': { type: 'geojson', data: EMPTY },
      'country-labels': { type: 'geojson', data: EMPTY },
      marine: { type: 'geojson', data: EMPTY, generateId: true },
      regions: { type: 'geojson', data: EMPTY, generateId: true },
      peaks: { type: 'geojson', data: EMPTY },
      points: { type: 'geojson', data: EMPTY },
      rivers: { type: 'geojson', data: EMPTY },
      'ocean-features': { type: 'geojson', data: EMPTY, attribution: 'Wikidata' },
      daylight: { type: 'geojson', data: EMPTY },
      'hist-labels': { type: 'geojson', data: EMPTY },
      hist: { type: 'geojson', data: EMPTY, generateId: true, attribution: '<a href="https://github.com/aourednik/historical-basemaps">historical-basemaps</a>' },
      admin1: { type: 'geojson', data: EMPTY, promoteId: 'key', attribution: '<a href="https://www.geoboundaries.org">geoBoundaries</a>' },
      'admin1-labels': { type: 'geojson', data: EMPTY },
      admin2: { type: 'geojson', data: EMPTY, promoteId: 'key' },
      'admin2-labels': { type: 'geojson', data: EMPTY },
      'admin1-capitals': { type: 'geojson', data: EMPTY },
      pins: { type: 'geojson', data: EMPTY },
      plates: { type: 'geojson', data: EMPTY, attribution: 'Placas: Bird (2003), PB2002' },
      volcanoes: { type: 'geojson', data: EMPTY },
      quakes: { type: 'geojson', data: EMPTY, attribution: 'Sismos: USGS' },
      'quiz-line': { type: 'geojson', data: EMPTY },
    },
    layers,
  } as StyleSpecification
}

/** Qué capas mostrar en cada lente. */
export function lensVisibility(style: StyleSpecification, lens: Lens, opts: { labels: boolean }) {
  const out: Record<string, boolean> = {}
  for (const layer of style.layers) {
    const meta = (layer as GeoLayer).metadata
    if (!meta) continue
    let visible = meta.lenses.includes(lens)
    if (meta.label && !opts.labels) visible = false
    if (lens === 'oceano' && layer.id === 'hillshade') visible = true
    out[layer.id] = visible
  }
  return out
}

