// Altura (o profundidad del mar) de cualquier punto, leyendo los píxeles de los mosaicos de
// relieve "terrarium" de AWS: altura = R*256 + G + B/256 - 32768 metros.

const ZOOM = 9
const tiles = new Map<string, Promise<ImageData | null>>()

function tileFor(lng: number, lat: number, z: number) {
  const n = 2 ** z
  const x = ((lng + 180) / 360) * n
  const latRad = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  return { x: Math.floor(x) % n, y: Math.floor(y), px: Math.floor((x % 1) * 256), py: Math.floor((y % 1) * 256) }
}

async function loadTile(z: number, x: number, y: number): Promise<ImageData | null> {
  const key = `${z}/${x}/${y}`
  let p = tiles.get(key)
  if (!p) {
    p = (async () => {
      try {
        const res = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${key}.png`)
        if (!res.ok) return null
        const bmp = await createImageBitmap(await res.blob())
        const canvas = new OffscreenCanvas(256, 256)
        const ctx = canvas.getContext('2d')
        if (!ctx) return null
        ctx.drawImage(bmp, 0, 0)
        return ctx.getImageData(0, 0, 256, 256)
      } catch {
        return null
      }
    })()
    tiles.set(key, p)
  }
  return p
}

export async function elevationAt(lng: number, lat: number): Promise<number | null> {
  const t = tileFor(lng, lat, ZOOM)
  const img = await loadTile(ZOOM, t.x, t.y)
  if (!img) return null
  const i = (t.py * 256 + t.px) * 4
  const [r, g, b] = [img.data[i], img.data[i + 1], img.data[i + 2]]
  return Math.round(r * 256 + g + b / 256 - 32768)
}
