// Caché de respuestas JSON en tres niveles: memoria → Cache Storage del navegador → red.
// La idea es pedir cada dato una sola vez: mientras no venza su TTL, no se vuelve a pedir.
// En disco solo queda lo que el navegador guarda en su caché (se puede borrar desde Ajustes).

export const HOUR = 3_600_000
export const DAY = 24 * HOUR

const CACHE_NAME = 'geofun-v1'
const STAMP = 'x-geofun-at'
const memory = new Map<string, unknown>()
const inflight = new Map<string, Promise<unknown>>()

async function openCache(): Promise<Cache | null> {
  try {
    return 'caches' in globalThis ? await caches.open(CACHE_NAME) : null
  } catch {
    return null
  }
}

/** Convierte cualquier clave en una URL válida para Cache Storage. */
function cacheUrl(key: string): string {
  return key.startsWith('http') ? key : `https://cache.geofun.local/${encodeURIComponent(key)}`
}

export interface CacheOptions {
  /** Tiempo de vida en ms. Por defecto 7 días. */
  ttl?: number
  /** Clave alternativa (por ejemplo, para consultas largas). */
  key?: string
  init?: RequestInit
  /** Si lo guardado venció, devolverlo igual al instante y pedir el dato nuevo por detrás. */
  swr?: boolean
}

/** El servidor contestó, pero con un error. Sirve para distinguir «no existe» (404) de «no pude preguntar». */
export class HttpError extends Error {
  readonly status: number
  constructor(status: number, host: string) {
    super(`HTTP ${status} (${host})`)
    this.status = status
  }
}

/** Cuánto se espera a que una fuente empiece a contestar. */
const FIRST_BYTE_MS = 20_000
/** Wikidata piensa la consulta entera antes de mandar nada, y ella misma la corta al minuto. */
const SPARQL_FIRST_BYTE_MS = 65_000
/** Cuánto puede quedarse quieta una descarga ya empezada. */
const STALL_MS = 20_000

/** Baja un texto y corta si la fuente deja de avanzar. No hay límite de duración total: un archivo de varios MB
 * en una red lenta puede tardar lo que haga falta mientras siga llegando algo. */
async function download(url: string, init?: RequestInit): Promise<string> {
  const host = new URL(url, globalThis.location?.href).hostname
  const ctrl = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const wait = (ms: number) => {
    clearTimeout(timer)
    timer = setTimeout(() => ctrl.abort(new Error(`${host} dejó de responder`)), ms)
  }
  try {
    wait(host === 'query.wikidata.org' ? SPARQL_FIRST_BYTE_MS : FIRST_BYTE_MS)
    const res = await fetch(url, { ...init, signal: ctrl.signal })
    if (!res.ok) {
      ctrl.abort() // el cuerpo del error no interesa
      throw new HttpError(res.status, host)
    }
    wait(STALL_MS)
    if (!res.body) return await res.text()
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let text = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return text + decoder.decode()
      text += decoder.decode(value, { stream: true })
      wait(STALL_MS)
    }
  } finally {
    clearTimeout(timer)
  }
}

export async function cachedJson<T>(url: string, opts: CacheOptions = {}): Promise<T> {
  const key = cacheUrl(opts.key ?? url)
  if (memory.has(key)) return memory.get(key) as T
  const pending = inflight.get(key)
  if (pending) return pending as Promise<T>

  const job = (async () => {
    const ttl = opts.ttl ?? 7 * DAY
    const cache = await openCache()
    const fromNetwork = async () => {
      const text = await download(url, opts.init)
      const data = JSON.parse(text)
      memory.set(key, data)
      if (cache) {
        cache
          .put(key, new Response(text, { headers: { 'content-type': 'application/json', [STAMP]: String(Date.now()) } }))
          .catch(() => {})
      }
      return data
    }
    let stale: unknown = undefined
    if (cache) {
      const hit = await cache.match(key)
      if (hit) {
        const at = Number(hit.headers.get(STAMP) ?? 0)
        const data = await hit.json().catch(() => undefined)
        if (data !== undefined && Date.now() - at < ttl) {
          memory.set(key, data)
          return data
        }
        if (data !== undefined && opts.swr) {
          memory.set(key, data)
          fromNetwork().catch(() => {})
          return data
        }
        stale = data
      }
    }
    try {
      return await fromNetwork()
    } catch (err) {
      // Sin red o servicio caído: mejor un dato viejo que nada.
      if (stale !== undefined) {
        memory.set(key, stale)
        return stale
      }
      throw err
    }
  })()

  inflight.set(key, job)
  try {
    return (await job) as T
  } finally {
    inflight.delete(key)
  }
}

export async function storageUsage(): Promise<{ usedMB: number } | null> {
  if (!navigator.storage?.estimate) return null
  const est = await navigator.storage.estimate()
  return { usedMB: (est.usage ?? 0) / 1_048_576 }
}

export async function clearCache(): Promise<void> {
  memory.clear()
  if ('caches' in globalThis) await caches.delete(CACHE_NAME)
}

/** Hash corto y estable para usar consultas largas como clave. */
export function hashKey(text: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 16777619)
    h2 = Math.imul(h2 ^ c, 2246822519)
  }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36)
}

/** Rechaza si la promesa no termina a tiempo. La promesa original sigue y, si es un pedido, queda guardada para
 * la próxima vez: sirve para no hacer esperar a nadie por una consulta lenta. */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms)
    p.then(
      (v) => {
        clearTimeout(t)
        resolve(v)
      },
      (e) => {
        clearTimeout(t)
        reject(e)
      },
    )
  })
}

/** Lo vencido nunca se borraba: cada artículo, consulta o línea de tiempo vista quedaba guardada para siempre.
 * Borra lo guardado hace más de `maxAge` (por defecto 120 días; lo que más dura vale 90) y devuelve cuántas
 * entradas sacó. Se corre como mucho una vez por semana. */
export async function sweepCache(maxAge = 120 * DAY, now = Date.now()): Promise<number> {
  const cache = await openCache()
  if (!cache) return 0
  let removed = 0
  for (const req of await cache.keys()) {
    const hit = await cache.match(req)
    const at = Number(hit?.headers.get(STAMP) ?? 0)
    if (!at || now - at > maxAge) {
      await cache.delete(req)
      removed++
    }
  }
  return removed
}

const SWEEP_KEY = 'geofun-barrido'

export function sweepCacheWeekly(now = Date.now()) {
  try {
    const last = Number(localStorage.getItem(SWEEP_KEY) ?? 0)
    if (now - last < 7 * DAY) return
    localStorage.setItem(SWEEP_KEY, String(now))
  } catch {
    return
  }
  const run = () => void sweepCache().catch(() => {})
  if ('requestIdleCallback' in globalThis) requestIdleCallback(run, { timeout: 30_000 })
  else setTimeout(run, 10_000)
}
