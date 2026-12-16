// Dónde es de día ahora: punto subsolar aproximado y la línea que separa el día de la noche.
import type { Feature, Polygon } from 'geojson'

const RAD = Math.PI / 180

/** Punto de la Tierra donde el Sol está justo encima (aprox., error menor a 1°). */
export function subsolarPoint(date = new Date()): [number, number] {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0)
  const dayOfYear = (date.getTime() - start) / 86_400_000
  const g = (2 * Math.PI / 365) * (dayOfYear - 1)
  // Declinación solar (fórmula de Spencer) y ecuación del tiempo, en minutos
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
    + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g)
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g))
  const utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60
  let lng = -(utcMinutes + eqTime - 720) / 4
  lng = ((lng + 540) % 360) - 180
  return [lng, decl / RAD]
}

/** Polígono del lado iluminado de la Tierra. */
export function daylightPolygon(date = new Date()): Feature<Polygon> {
  const [sunLng, sunLat] = subsolarPoint(date)
  const decl = (Math.abs(sunLat) < 0.1 ? 0.1 * Math.sign(sunLat || 1) : sunLat) * RAD
  const line: [number, number][] = []
  for (let lng = -180; lng <= 180; lng += 2) {
    const h = (lng - sunLng) * RAD
    const lat = Math.atan(-Math.cos(h) / Math.tan(decl)) / RAD
    line.push([lng, lat])
  }
  // Si el Sol está en el hemisferio norte, el polo norte está iluminado (y al revés).
  const pole = sunLat >= 0 ? 89.9 : -89.9
  const ring: [number, number][] = [...line, [180, pole], [-180, pole], line[0]]
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }
}
