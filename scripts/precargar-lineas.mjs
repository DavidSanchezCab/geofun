// Deja como archivos, dentro de la app ya construida, lo que más tarda en pedirse a Wikidata, para que abra al instante:
// - las consultas pesadas (los países al abrir la app, los hechos famosos, los ríos de las ciudades, los ejemplos de
//   accidentes geográficos y las proyecciones), en datos/consultas/<hash de la consulta>.json;
// - las líneas de tiempo de los países del G20 (la lista también sale de Wikidata), en datos/lineas/.
// Usa el mismo código que la app, así que las consultas son exactamente las mismas. Corre en cada publicación y los
// lunes: los datos siguen saliendo de Wikidata.
// Uso: node scripts/precargar-lineas.mjs [carpeta]   (por defecto dist; correr después de `npm run build`)
// Si Wikidata no responde no falla: lo que no salió se consulta en vivo desde la app.
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runnerImport } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = resolve(root, process.argv[2] ?? 'dist')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// En GitHub Actions, las fallas se marcan como aviso para que se vean en el resumen de la corrida y no queden
// enterradas en el registro (la publicación sigue igual: lo que falta se consulta en vivo).
const avisar = (texto) => console.warn(process.env.GITHUB_ACTIONS ? `::warning::${texto}` : texto)

// Wikidata pide que cada programa que consulta se identifique.
const baseFetch = globalThis.fetch
globalThis.fetch = (input, init = {}) => {
  const headers = new Headers(init.headers)
  if (!headers.has('User-Agent')) headers.set('User-Agent', 'geofun-precarga/1.0 (lineas de tiempo)')
  return baseFetch(input, { ...init, headers })
}

const load = async (file) => (await runnerImport(join(root, file), { root, configFile: false, logLevel: 'error' })).module
const tl = await load('src/lib/timeline.ts')
const generado = new Date().toISOString()

// --- Consultas pesadas -------------------------------------------------------------------------------------------
const wd = await load('src/lib/wikidata.ts')
const { hashKey } = await load('src/lib/cache.ts')
const consultas = new Map() // hash → filas
const pendientes = new Set()
let grabando = false
const conUA = globalThis.fetch
globalThis.fetch = (input, init) => {
  const res = conUA(input, init)
  const url = new URL(typeof input === 'string' ? input : input.url)
  if (grabando && url.hostname === 'query.wikidata.org') {
    const query = url.searchParams.get('query')
    const p = res
      .then((r) => (r.ok ? r.clone().json() : null))
      .then((data) => data && consultas.set(hashKey(query), wd.bindingsToRows(data.results.bindings)))
      .catch(() => {})
      .finally(() => pendientes.delete(p))
    pendientes.add(p)
  }
  return res
}

const intentar = async (nombre, fn) => {
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const t0 = Date.now()
      await fn()
      console.log(`${nombre}: listo (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
      return
    } catch (err) {
      console.warn(`${nombre}: falló el intento ${intento} (${err.message})`)
      if (intento < 3) await sleep(5000 * intento)
    }
  }
  avisar(`${nombre}: no se precargó; en la app se consulta en vivo.`)
}

grabando = true
const geo = await load('src/lib/geo.ts')
const landforms = await load('src/lib/landforms.ts')
const datosAccidentes = await load('src/data/landforms.ts')
const proyecciones = await load('src/lib/projections.ts')
const datosProyecciones = await load('src/data/projections.ts')
const geologia = await load('src/lib/geology.ts')
await intentar('Países', () => geo.fetchCountryMeta())
await intentar('Hechos famosos', () => wd.famousEvents())
await intentar('Ríos de las ciudades', () => wd.cityRivers())
await intentar('Ejemplos de accidentes geográficos', async () => {
  const qids = await landforms.conceptQids()
  const jugables = datosAccidentes.CONCEPTS.filter((c) => datosAccidentes.PLAYABLE_GROUPS.includes(c.group) && qids.has(c.id))
  const faltan = []
  for (const c of jugables) await landforms.examplesOf(qids.get(c.id), { limit: 8 }).catch(() => faltan.push(c.id))
  if (faltan.length) avisar(`Ejemplos de accidentes sin precargar (Wikidata no contestó): ${faltan.join(', ')}.`)
})
await intentar('Volcanes', () => geologia.volcanoes())
await intentar('Proyecciones', async () => {
  await proyecciones.projectionMeta(datosProyecciones.PROJECTIONS.map((p) => p.qid))
  for (const qid of new Set(Object.values(datosProyecciones.PRESERVES).map((f) => f.qid))) await proyecciones.projectionMeta([qid], { parentArticle: true })
})
// Lo que quedó en vuelo (por ejemplo, los países si tardaron más que el límite de la app) se espera igual.
while (pendientes.size) await Promise.allSettled([...pendientes])
grabando = false

const dirConsultas = join(out, wd.PRELOAD_QUERIES_DIR)
await mkdir(dirConsultas, { recursive: true })
for (const [hash, filas] of consultas) await writeFile(join(dirConsultas, `${hash}.json`), JSON.stringify({ v: 1, generado, filas }))
await writeFile(join(dirConsultas, 'indice.json'), JSON.stringify({ v: 1, generado, consultas: [...consultas.keys()] }))
console.log(`Consultas precargadas: ${consultas.size} en ${dirConsultas}`)

// --- Líneas de tiempo del G20 ------------------------------------------------------------------------------------
const dir = join(out, tl.PRELOAD_DIR)
await mkdir(dir, { recursive: true })

let countries = []
try {
  countries = await tl.g20Countries()
} catch (err) {
  avisar(`No pude pedir la lista del G20 a Wikidata (${err.message}): sin líneas precargadas.`)
}

const paises = {}
for (const c of countries) {
  const t0 = Date.now()
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const eventos = await tl.liveTimeline(c.qid)
      await writeFile(join(dir, `${c.qid}.json`), JSON.stringify({ v: 1, generado, eventos }))
      paises[c.qid] = c.name
      console.log(`${c.name}: ${eventos.length} hechos (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
      break
    } catch (err) {
      console.warn(`${c.name}: falló el intento ${intento} (${err.message})`)
      if (intento < 3) await sleep(5000 * intento)
    }
  }
  if (!paises[c.qid]) avisar(`Línea de tiempo de ${c.name}: no se precargó; en la app se consulta en vivo.`)
}

await writeFile(join(dir, 'indice.json'), JSON.stringify({ v: 1, generado, paises }))
console.log(`Listo: ${Object.keys(paises).length} de ${countries.length} países en ${dir}`)
process.exit(0)
