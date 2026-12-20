import { describe, expect, it } from 'vitest'
import { buildStyle, lensVisibility, LOW_ZOOM } from './style'

describe('lentes del mapa', () => {
  const style = buildStyle()
  it('cada lente muestra su base', () => {
    expect(lensVisibility(style, 'satelite', { labels: true }).sat).toBe(true)
    expect(lensVisibility(style, 'geografia', { labels: true }).sat).toBe(false)
    expect(lensVisibility(style, 'fisico', { labels: true }).relief).toBe(true)
    expect(lensVisibility(style, 'historia', { labels: true })['hist-fill']).toBe(true)
    const geo = lensVisibility(style, 'geologia', { labels: true })
    for (const id of ['relief', 'plates', 'volcanoes', 'quakes']) expect(geo[id], id).toBe(true)
    expect(lensVisibility(style, 'geografia', { labels: true }).quakes).toBe(false)
  })
  it('sin nombres (modo juego) se apagan todas las etiquetas', () => {
    const vis = lensVisibility(style, 'geografia', { labels: false })
    for (const id of ['country-labels', 'city-labels', 'marine-labels', 'admin1-labels']) expect(vis[id]).toBe(false)
    expect(vis['countries-fill']).toBe(true)
  })
  it('todas las capas usan fuentes que existen', () => {
    for (const layer of style.layers) if ('source' in layer && layer.source) expect(style.sources[layer.source as string], layer.id).toBeDefined()
  })
  it('con el mapa lejos no se piden mosaicos de OpenFreeMap (pesan 300-850 KB cada uno)', () => {
    expect((style.sources.ofm as { minzoom?: number }).minzoom).toBe(LOW_ZOOM)
    const byId = new Map(style.layers.map((l) => [l.id, l]))
    for (const id of ['land-low', 'lakes-low', 'capitals-low', 'city-labels-low']) expect(byId.get(id)?.maxzoom, id).toBe(LOW_ZOOM)
  })
})
