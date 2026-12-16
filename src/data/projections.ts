// Catálogo de proyecciones: solo la matemática (funciones de d3) y qué propiedad conserva cada una,
// que es parte de su definición. El nombre, el autor, la fecha y la explicación se leen de
// Wikidata y Wikipedia con el identificador `qid`.
import {
  geoAzimuthalEquidistant,
  geoConicConformal,
  geoConicEqualArea,
  geoEqualEarth,
  geoEqualEarthRaw,
  geoEquirectangular,
  geoEquirectangularRaw,
  geoGnomonic,
  geoMercator,
  geoMercatorRaw,
  geoNaturalEarth1,
  geoNaturalEarth1Raw,
  geoOrthographic,
  geoStereographic,
  geoTransverseMercator,
  type GeoProjection,
  type GeoRawProjection,
} from 'd3-geo'
import {
  geoCylindricalEqualArea,
  geoCylindricalEqualAreaRaw,
  geoInterruptedHomolosine,
  geoMollweide,
  geoMollweideRaw,
  geoRobinson,
  geoRobinsonRaw,
  geoSinusoidal,
  geoSinusoidalRaw,
  geoVanDerGrinten,
  geoVanDerGrintenRaw,
  geoWinkel3,
  geoWinkel3Raw,
} from 'd3-geo-projection'

export type Preserves = 'conforme' | 'equivalente' | 'equidistante' | 'compromiso' | 'perspectiva'

/** Etiqueta de cada familia y el ítem de Wikidata que la explica. */
export const PRESERVES: Record<Preserves, { label: string; qid: string; color: string }> = {
  conforme: { label: 'Conforme', qid: 'Q1522071', color: '#2dd4bf' },
  equivalente: { label: 'Equivalente', qid: 'Q761699', color: '#fbbf24' },
  equidistante: { label: 'Equidistante', qid: 'Q186386', color: '#a78bfa' },
  compromiso: { label: 'De compromiso', qid: 'Q186386', color: '#fb7185' },
  perspectiva: { label: 'Perspectiva', qid: 'Q186386', color: '#38bdf8' },
}

const RAD = Math.PI / 180
const mercatorClampedRaw: GeoRawProjection = (l, p) => geoMercatorRaw(l, Math.max(-85 * RAD, Math.min(85 * RAD, p)))

export interface ProjectionDef {
  id: string
  qid: string
  preserves: Preserves
  make: () => GeoProjection
  raw?: GeoRawProjection // para animar la transformación entre proyecciones del mundo entero
  globe?: boolean // muestra un hemisferio y se puede girar
  maxLat?: number // Mercator no llega a los polos
}

export const PROJECTIONS: ProjectionDef[] = [
  { id: 'mercator', qid: 'Q309372', preserves: 'conforme', make: () => geoMercator(), raw: mercatorClampedRaw, maxLat: 85 },
  { id: 'equirectangular', qid: 'Q1326965', preserves: 'equidistante', make: () => geoEquirectangular(), raw: geoEquirectangularRaw },
  { id: 'gallpeters', qid: 'Q27123', preserves: 'equivalente', make: () => geoCylindricalEqualArea().parallel(45), raw: geoCylindricalEqualAreaRaw(45 * RAD) },
  { id: 'mollweide', qid: 'Q1141440', preserves: 'equivalente', make: () => geoMollweide(), raw: geoMollweideRaw },
  { id: 'equalearth', qid: 'Q56192172', preserves: 'equivalente', make: () => geoEqualEarth(), raw: geoEqualEarthRaw },
  { id: 'sinusoidal', qid: 'Q773174', preserves: 'equivalente', make: () => geoSinusoidal(), raw: geoSinusoidalRaw },
  { id: 'robinson', qid: 'Q963903', preserves: 'compromiso', make: () => geoRobinson(), raw: geoRobinsonRaw },
  { id: 'winkel3', qid: 'Q861364', preserves: 'compromiso', make: () => geoWinkel3(), raw: geoWinkel3Raw },
  { id: 'naturalearth', qid: 'Q14994971', preserves: 'compromiso', make: () => geoNaturalEarth1(), raw: geoNaturalEarth1Raw },
  { id: 'vandergrinten', qid: 'Q1026877', preserves: 'compromiso', make: () => geoVanDerGrinten(), raw: geoVanDerGrintenRaw },
  { id: 'homolosine', qid: 'Q1189702', preserves: 'equivalente', make: () => geoInterruptedHomolosine() },
  { id: 'orthographic', qid: 'Q1753242', preserves: 'perspectiva', make: () => geoOrthographic(), globe: true },
  { id: 'azimuthal', qid: 'Q1753196', preserves: 'equidistante', make: () => geoAzimuthalEquidistant(), globe: true },
  { id: 'stereographic', qid: 'Q866099', preserves: 'conforme', make: () => geoStereographic(), globe: true },
  { id: 'gnomonic', qid: 'Q246599', preserves: 'perspectiva', make: () => geoGnomonic(), globe: true },
  { id: 'lambert', qid: 'Q541151', preserves: 'conforme', make: () => geoConicConformal().parallels([20, 60]) },
  { id: 'albers', qid: 'Q1587118', preserves: 'equivalente', make: () => geoConicEqualArea().parallels([20, 50]) },
  { id: 'transverse', qid: 'Q1329238', preserves: 'conforme', make: () => geoTransverseMercator().rotate([66, 0]) },
]

export const PROJECTION_BY_ID = new Map(PROJECTIONS.map((p) => [p.id, p]))
