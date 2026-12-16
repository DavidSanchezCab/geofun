// Capas de datos reales del océano (NASA GIBS). Acá solo se elige qué capas ofrecer;
// la fecha del dato y la leyenda se piden a la NASA en el momento.

export interface OceanLayer {
  id: string
  label: string // texto del botón
  gibs: string // identificador de la capa en GIBS
  level: number // zoom máximo de la capa (GoogleMapsCompatible_LevelN)
  ext: 'png' | 'jpeg'
  legend: string // nombre de la paleta de colores en GIBS (de ahí sale la imagen de la leyenda)
}

const GIBS = 'https://gibs.earthdata.nasa.gov'

export const OCEAN_LAYERS: OceanLayer[] = [
  { id: 'sst', label: 'Temperatura', gibs: 'GHRSST_L4_MUR_Sea_Surface_Temperature', level: 7, ext: 'png', legend: 'GHRSST_Sea_Surface_Temperature' },
  { id: 'zonal', label: 'Corrientes este ↔ oeste', gibs: 'OSCAR_Sea_Surface_Currents_Zonal', level: 6, ext: 'png', legend: 'OSCAR_Sea_Surface_Currents_Zonal' },
  { id: 'meridional', label: 'Corrientes norte ↔ sur', gibs: 'OSCAR_Sea_Surface_Currents_Meridional', level: 6, ext: 'png', legend: 'OSCAR_Sea_Surface_Currents_Meridional' },
  { id: 'chl', label: 'Vida (clorofila)', gibs: 'OCI_PACE_Chlorophyll_a', level: 7, ext: 'png', legend: 'MODIS_Chlorophyll' },
  { id: 'ice', label: 'Hielo marino', gibs: 'GHRSST_L4_MUR_Sea_Ice_Concentration', level: 7, ext: 'png', legend: 'GHRSST_Sea_Ice_Concentration' },
]

export function gibsTiles(layer: Pick<OceanLayer, 'gibs' | 'level' | 'ext'>, date = 'default'): string {
  return `${GIBS}/wmts/epsg3857/best/${layer.gibs}/default/${date}/GoogleMapsCompatible_Level${layer.level}/{z}/{y}/{x}.${layer.ext}`
}

export function gibsLegend(legend: string): string {
  return `${GIBS}/legends/${legend}_H.png`
}

export function gibsDomains(layer: Pick<OceanLayer, 'gibs' | 'level'>, from: string, to: string): string {
  return `${GIBS}/wmts/epsg3857/best/1.0.0/${layer.gibs}/default/GoogleMapsCompatible_Level${layer.level}/all/${from}--${to}.xml`
}

export function gibsMetadata(gibsId: string): string {
  return `${GIBS}/layer-metadata/v1.0/${gibsId}.json`
}

/** Clases de Wikidata que se muestran como puntos en el lente Océano (fosas, dorsales, corrientes…). */
export const OCEAN_FEATURE_CONCEPTS = ['fosa', 'dorsal', 'corriente', 'monte-submarino']
