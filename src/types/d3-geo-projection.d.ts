// Tipos mínimos para d3-geo-projection (el paquete no trae los suyos).
declare module 'd3-geo-projection' {
  import type { GeoProjection, GeoRawProjection } from 'd3-geo'
  export function geoRobinson(): GeoProjection
  export const geoRobinsonRaw: GeoRawProjection
  export function geoWinkel3(): GeoProjection
  export const geoWinkel3Raw: GeoRawProjection
  export function geoMollweide(): GeoProjection
  export const geoMollweideRaw: GeoRawProjection
  export function geoSinusoidal(): GeoProjection
  export const geoSinusoidalRaw: GeoRawProjection
  export function geoCylindricalEqualArea(): GeoProjection & { parallel(p: number): GeoProjection }
  export function geoCylindricalEqualAreaRaw(phi0: number): GeoRawProjection
  export function geoInterruptedHomolosine(): GeoProjection
  export function geoVanDerGrinten(): GeoProjection
  export const geoVanDerGrintenRaw: GeoRawProjection
}
