import { describe, expect, it } from 'vitest'
import { buildStyle, lensVisibility } from './style'

describe('lentes del mapa', () => {
  const style = buildStyle()
  it('cada lente muestra su base', () => {
    expect(lensVisibility(style, 'satelite', { labels: true }).sat).toBe(true)
    expect(lensVisibility(style, 'geografia', { labels: true }).sat).toBe(false)
    expect(lensVisibility(style, 'fisico', { labels: true }).relief).toBe(true)
    expect(lensVisibility(style, 'historia', { labels: true })['hist-fill']).toBe(true)
  })
  it('sin nombres (modo juego) se apagan todas las etiquetas', () => {
    const vis = lensVisibility(style, 'geografia', { labels: false })
    for (const id of ['country-labels', 'city-labels', 'marine-labels', 'admin1-labels']) expect(vis[id]).toBe(false)
    expect(vis['countries-fill']).toBe(true)
  })
  it('todas las capas usan fuentes que existen', () => {
    for (const layer of style.layers) if ('source' in layer && layer.source) expect(style.sources[layer.source as string], layer.id).toBeDefined()
  })
})
