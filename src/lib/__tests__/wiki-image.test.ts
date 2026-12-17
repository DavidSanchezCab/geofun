import { describe, expect, it } from 'vitest'
import { pageImage } from '../wiki'

const thumb = (w: number) => ({ source: `https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Tiber.jpg/${w}px-Tiber.jpg`, width: w, height: w })

describe('pageImage', () => {
  it('pide la miniatura de 960 px en vez de la original pesada', () => {
    expect(pageImage({ thumbnail: thumb(320), originalimage: { source: 'orig.jpg', width: 4000, height: 3000 } })).toBe(
      'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Tiber.jpg/960px-Tiber.jpg',
    )
  })
  it('si la original ya es chica, usa la original', () => {
    expect(pageImage({ thumbnail: thumb(320), originalimage: { source: 'orig.jpg', width: 800, height: 600 } })).toBe('orig.jpg')
  })
  it('sin miniatura cae en la original, y sin nada no hay imagen', () => {
    expect(pageImage({ originalimage: { source: 'orig.jpg', width: 4000, height: 3000 } })).toBe('orig.jpg')
    expect(pageImage({})).toBeUndefined()
  })
})
