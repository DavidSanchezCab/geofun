// Arma las líneas de tiempo de los países del G20 (la lista también sale de Wikidata) y las deja como archivos
// dentro de la app ya construida, para que abran al instante. Usa el mismo código que la app (src/lib/timeline.ts).
// Uso: node scripts/precargar-lineas.mjs [carpeta]   (por defecto dist; correr después de `npm run build`)
// Si Wikidata no responde no falla: los países que no salieron se consultan en vivo desde la app.
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runnerImport } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = resolve(root, process.argv[2] ?? 'dist')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Wikidata pide que cada programa que consulta se identifique.
const baseFetch = globalThis.fetch
globalThis.fetch = (input, init = {}) => {
  const headers = new Headers(init.headers)
  if (!headers.has('User-Agent')) headers.set('User-Agent', 'geofun-precarga/1.0 (lineas de tiempo)')
  return baseFetch(input, { ...init, headers })
}

const { module: tl } = await runnerImport(join(root, 'src/lib/timeline.ts'), { root, configFile: false, logLevel: 'error' })
const dir = join(out, tl.PRELOAD_DIR)
await mkdir(dir, { recursive: true })
const generado = new Date().toISOString()

let countries = []
try {
  countries = await tl.g20Countries()
} catch (err) {
  console.warn(`No pude pedir la lista del G20 a Wikidata (${err.message}): sin líneas precargadas.`)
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
}

await writeFile(join(dir, 'indice.json'), JSON.stringify({ v: 1, generado, paises }))
console.log(`Listo: ${Object.keys(paises).length} de ${countries.length} países en ${dir}`)
process.exit(0)
