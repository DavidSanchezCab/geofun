// "¿Sabías que…?" generado con datos: cada generador hace una consulta (Wikidata, Wikipedia o la
// geometría de los países) y arma la frase con lo que encuentra. No hay ningún dato escrito a mano.
import { DAY } from './cache'
import { loadCountries, type CountryFeature, type CountryIndex } from './geo'
import { onThisDay, sectionParagraphs, sections } from './wiki'
import { isQidLabel, parsePoint, qidOf, sparql } from './wikidata'
import { fmtInt, pick, shuffle } from './text'
import { oceanFeatures } from './ocean'

export interface Curiosity {
  key: string
  emoji: string
  topic: string
  title: string
  text: string
  coord?: [number, number]
  zoom?: number
  wiki?: string
  countries?: string[] // ids de Natural Earth para resaltar
  source: string
}

type Generator = { id: string; emoji: string; topic: string; run: (idx: CountryIndex) => Promise<Curiosity[]> }

const SOV = 'wdt:P31 wd:Q3624078'
const ALIVE = 'FILTER NOT EXISTS { ?c wdt:P576 ?gone }'
const label = (f?: CountryFeature) => f?.properties.name ?? ''
const center = (f: CountryFeature): [number, number] => [f.properties.labelX, f.properties.labelY]

const GENERATORS: Generator[] = [
  {
    id: 'capital-alta',
    emoji: '🏔️',
    topic: 'Capitales',
    run: async (idx) => {
      const rows = await sparql(`SELECT ?c ?capLabel ?elev ?coord WHERE { ?c ${SOV} ; wdt:P36 ?cap . ${ALIVE}
        ?cap wdt:P2044 ?elev ; wdt:P625 ?coord . SERVICE wikibase:label { bd:serviceParam wikibase:language "es". } } ORDER BY DESC(?elev) LIMIT 6`, 30 * DAY)
      return rows.slice(0, 4).map((r, i) => {
        const f = idx.byQid.get(qidOf(r.c))
        return {
          key: `capital-alta-${i}`, emoji: '🏔️', topic: 'Capitales',
          title: i === 0 ? 'La capital más alta del mundo' : `La ${i + 1}.ª capital más alta`,
          text: `${r.capLabel} (${label(f)}) está a ${fmtInt(Number(r.elev))} m sobre el nivel del mar.`,
          coord: parsePoint(r.coord) ?? undefined, zoom: 11, wiki: r.capLabel, countries: f ? [f.properties.id] : [], source: 'Wikidata',
        }
      })
    },
  },
  {
    id: 'varias-capitales',
    emoji: '🏛️',
    topic: 'Capitales',
    run: async (idx) =>
      idx.quiz
        .filter((f) => f.properties.capitals.length > 1)
        .map((f) => ({
          key: `varias-${f.properties.id}`, emoji: '🏛️', topic: 'Capitales',
          title: `${label(f)} tiene ${f.properties.capitals.length} capitales`,
          text: `Según Wikidata, sus capitales son ${f.properties.capitals.map((c) => c.name).join(', ').replace(/, ([^,]*)$/, ' y $1')}.`,
          coord: f.properties.capitals[0].coord ?? center(f), zoom: 5, wiki: label(f), countries: [f.properties.id], source: 'Wikidata',
        })),
  },
  {
    id: 'nombre',
    emoji: '🔤',
    topic: 'De dónde viene el nombre',
    run: async (idx) => {
      const rows = await sparql(`SELECT ?c ?nLabel WHERE { ?c ${SOV} ; wdt:P138 ?n . ${ALIVE}
        SERVICE wikibase:label { bd:serviceParam wikibase:language "es". } }`, 30 * DAY)
      const by = new Map<string, string[]>()
      for (const r of rows) {
        if (isQidLabel(r.nLabel)) continue
        const list = by.get(qidOf(r.c)) ?? []
        list.push(r.nLabel)
        by.set(qidOf(r.c), list)
      }
      return Array.from(by.entries()).flatMap(([qid, names]) => {
        const f = idx.byQid.get(qid)
        if (!f) return []
        return [{
          key: `nombre-${qid}`, emoji: '🔤', topic: 'De dónde viene el nombre',
          title: `¿Por qué ${label(f)} se llama así?`,
          text: `Su nombre hace referencia a: ${names.join(' y ')}.`,
          coord: center(f), zoom: 4, wiki: label(f), countries: [f.properties.id], source: 'Wikidata',
        }]
      })
    },
  },
  {
    id: 'toponimia',
    emoji: '📖',
    topic: 'De dónde viene el nombre',
    run: async (idx) => {
      const f = pick(idx.quiz)
      const secs = await sections(label(f))
      const sec = secs.find((s) => /toponim|etimolog|origen del nombre|denominaci/i.test(s.line))
      if (!sec) return []
      const [first] = await sectionParagraphs(label(f), sec.index, 1)
      if (!first) return []
      return [{
        key: `toponimia-${f.properties.id}`, emoji: '📖', topic: 'De dónde viene el nombre',
        title: `El nombre de ${label(f)}`, text: first,
        coord: center(f), zoom: 4, wiki: label(f), countries: [f.properties.id], source: 'Wikipedia',
      }]
    },
  },
  {
    id: 'vecinos-record',
    emoji: '🤝',
    topic: 'Fronteras',
    run: async (idx) => {
      const counts = idx.quiz
        .map((f) => ({ f, n: Array.from(idx.neighbors.get(f.properties.id) ?? []).filter((id) => idx.byId.get(id)?.properties.sovereign).length }))
        .sort((a, b) => b.n - a.n)
      const top = counts.filter((c) => c.n === counts[0].n)
      return [{
        key: 'vecinos-record', emoji: '🤝', topic: 'Fronteras',
        title: 'Los países con más vecinos',
        text: `${top.map((t) => label(t.f)).join(' y ')} ${top.length > 1 ? 'limitan' : 'limita'} por tierra con ${counts[0].n} países soberanos cada uno: el récord mundial.`,
        coord: center(top[0].f), zoom: 3, wiki: label(top[0].f), countries: top.map((t) => t.f.properties.id), source: 'Natural Earth + Wikidata',
      }]
    },
  },
  {
    id: 'vecinos-sorpresa',
    emoji: '😮',
    topic: 'Fronteras',
    run: async (idx) => {
      // Vecinos por tierra que según Wikidata no comparten ningún continente (p. ej., por territorios de ultramar).
      const out: Curiosity[] = []
      for (const f of idx.fc.features) {
        for (const nId of idx.neighbors.get(f.properties.id) ?? []) {
          const n = idx.byId.get(nId)
          if (!n || f.properties.id > nId) continue
          const a = f.properties.continents
          const b = n.properties.continents
          if (!a.length || !b.length || a.some((x) => b.includes(x))) continue
          out.push({
            key: `sorpresa-${f.properties.id}-${nId}`, emoji: '😮', topic: 'Fronteras',
            title: `${label(f)} limita con ${label(n)}`,
            text: `Aunque uno está en ${a.join(' y ')} y el otro en ${b.join(' y ')}, comparten una frontera terrestre.`,
            coord: center(n), zoom: 4, wiki: label(f), countries: [f.properties.id, nId], source: 'Natural Earth + Wikidata',
          })
        }
      }
      return out
    },
  },
  {
    id: 'sin-mar',
    emoji: '🏜️',
    topic: 'Países',
    run: async (idx) => {
      const rows = await sparql(`SELECT ?c WHERE { ?c wdt:P31 wd:Q123480 ; ${SOV} . ${ALIVE} }`, 30 * DAY)
      const landlocked = new Set(rows.map((r) => idx.byQid.get(qidOf(r.c))?.properties.id).filter((x): x is string => !!x))
      const doubly = Array.from(landlocked).filter((id) => {
        const ns = Array.from(idx.neighbors.get(id) ?? [])
        return ns.length > 0 && ns.every((n) => landlocked.has(n) || !idx.byId.get(n)?.properties.sovereign)
      })
      const items: Curiosity[] = doubly.map((id) => {
        const f = idx.byId.get(id)!
        return {
          key: `doble-${id}`, emoji: '🏜️', topic: 'Países',
          title: `${label(f)}: doblemente sin mar`,
          text: `${label(f)} no tiene salida al mar y ninguno de sus vecinos la tiene: para llegar a la costa hay que cruzar al menos dos fronteras.`,
          coord: center(f), zoom: 5, wiki: label(f), countries: [id], source: 'Wikidata + Natural Earth',
        }
      })
      items.push({
        key: 'sin-mar-total', emoji: '🏜️', topic: 'Países', title: `${landlocked.size} países sin salida al mar`,
        text: `Hay ${landlocked.size} Estados soberanos sin costa. Algunos: ${shuffle(Array.from(landlocked)).slice(0, 5).map((id) => label(idx.byId.get(id))).join(', ')}.`,
        countries: Array.from(landlocked), source: 'Wikidata',
      })
      return items
    },
  },
  {
    id: 'rios',
    emoji: '🌊',
    topic: 'Ríos',
    run: async () => {
      const rows = await sparql(`SELECT ?r ?rLabel ?len ?mouthLabel ?coord WHERE { ?r wdt:P31 wd:Q4022 ; wdt:P2043 ?len ; wikibase:sitelinks ?sl .
        FILTER(?sl > 60) OPTIONAL { ?r wdt:P403 ?mouth } OPTIONAL { ?r wdt:P625 ?coord }
        SERVICE wikibase:label { bd:serviceParam wikibase:language "es". } } ORDER BY DESC(?len) LIMIT 12`, 30 * DAY)
      const seen = new Set<string>()
      return rows.filter((r) => !seen.has(r.r) && seen.add(r.r)).map((r, i) => ({
        key: `rio-${qidOf(r.r)}`, emoji: '🌊', topic: 'Ríos',
        title: `${r.rLabel}: puesto ${i + 1} entre los ríos más largos`,
        text: `Mide unos ${fmtInt(Number(r.len))} km${r.mouthLabel && !isQidLabel(r.mouthLabel) ? ` y desemboca en ${r.mouthLabel}` : ''}.`,
        coord: parsePoint(r.coord) ?? undefined, zoom: 5, wiki: r.rLabel, source: 'Wikidata',
      }))
    },
  },
  {
    id: 'lagos',
    emoji: '💧',
    topic: 'Lagos',
    run: async () => {
      const rows = await sparql(`SELECT ?l ?lLabel ?depth ?coord WHERE { ?l wdt:P31 wd:Q23397 ; wdt:P4511 ?depth ; wdt:P625 ?coord ; wikibase:sitelinks ?sl .
        FILTER(?sl > 30) SERVICE wikibase:label { bd:serviceParam wikibase:language "es". } } ORDER BY DESC(?depth) LIMIT 8`, 30 * DAY)
      const seen = new Set<string>()
      return rows.filter((r) => !seen.has(r.l) && seen.add(r.l)).map((r, i) => ({
        key: `lago-${qidOf(r.l)}`, emoji: '💧', topic: 'Lagos',
        title: i === 0 ? 'El lago más profundo del mundo' : `Uno de los lagos más profundos`,
        text: `${r.lLabel} llega a ${fmtInt(Number(r.depth))} m de profundidad.`,
        coord: parsePoint(r.coord) ?? undefined, zoom: 7, wiki: r.lLabel, source: 'Wikidata',
      }))
    },
  },
  {
    id: 'cumbres',
    emoji: '⛰️',
    topic: 'Montañas',
    run: async () => {
      const rows = await sparql(`SELECT ?m ?mLabel ?elev ?contLabel ?coord WHERE { ?m wdt:P31 wd:Q8502 ; wdt:P2044 ?elev ; wdt:P30 ?cont ; wdt:P625 ?coord ; wikibase:sitelinks ?sl .
        FILTER(?sl > 40) SERVICE wikibase:label { bd:serviceParam wikibase:language "es". } } ORDER BY DESC(?elev) LIMIT 300`, 30 * DAY)
      const best = new Map<string, (typeof rows)[number]>()
      for (const r of rows) if (!isQidLabel(r.contLabel) && !best.has(r.contLabel)) best.set(r.contLabel, r)
      return Array.from(best.values()).map((r) => ({
        key: `cumbre-${qidOf(r.m)}`, emoji: '⛰️', topic: 'Montañas',
        title: `El techo de ${r.contLabel}`,
        text: `${r.mLabel}, con ${fmtInt(Number(r.elev))} m, es la montaña más alta de ${r.contLabel}.`,
        coord: parsePoint(r.coord) ?? undefined, zoom: 10, wiki: r.mLabel, source: 'Wikidata',
      }))
    },
  },
  {
    id: 'mano',
    emoji: '🚗',
    topic: 'Países',
    run: async (idx) => {
      // Se agrupa por el valor que tenga Wikidata y se cuenta el lado menos común.
      const rows = await sparql(`SELECT ?c ?sideLabel WHERE { ?c ${SOV} ; wdt:P1622 ?side . ${ALIVE}
        SERVICE wikibase:label { bd:serviceParam wikibase:language "es". } }`, 30 * DAY)
      const groups = new Map<string, CountryFeature[]>()
      for (const r of rows) {
        const f = idx.byQid.get(qidOf(r.c))
        if (!f || isQidLabel(r.sideLabel)) continue
        groups.set(r.sideLabel, [...(groups.get(r.sideLabel) ?? []), f])
      }
      const sorted = Array.from(groups.entries()).sort((a, b) => a[1].length - b[1].length)
      if (sorted.length < 2) return []
      const [side, fs] = sorted[0]
      return [{
        key: 'mano', emoji: '🚗', topic: 'Países', title: `En ${fs.length} países se maneja por la ${side}`,
        text: `Por ejemplo en ${shuffle(fs).slice(0, 5).map(label).join(', ')}. En el resto (${sorted.slice(1).map(([, g]) => g.length).join(' + ')}) se va por el otro lado.`,
        countries: fs.map((f) => f.properties.id), source: 'Wikidata',
      }]
    },
  },
  {
    id: 'fosas',
    emoji: '🕳️',
    topic: 'Océano',
    run: async () => {
      const fc = await oceanFeatures()
      return fc.features
        .filter((f) => f.properties.concept === 'fosa' && f.properties.depth)
        .sort((a, b) => (b.properties.depth ?? 0) - (a.properties.depth ?? 0))
        .slice(0, 6)
        .map((f, i) => ({
          key: `fosa-${f.properties.qid}`, emoji: '🕳️', topic: 'Océano',
          title: i === 0 ? 'El lugar más profundo del océano' : 'Una de las fosas más profundas',
          text: `${f.properties.name} llega a ${fmtInt(f.properties.depth!)} m bajo el nivel del mar.`,
          coord: f.properties.coord, zoom: 5, wiki: f.properties.article ?? f.properties.name, source: 'Wikidata',
        }))
    },
  },
  {
    id: 'hoy',
    emoji: '📅',
    topic: 'Un día como hoy',
    run: async () => {
      const events = await onThisDay()
      return events
        .filter((e) => e.pages.some((p) => p.coordinates))
        .map((e) => {
          const page = e.pages.find((p) => p.coordinates)!
          return {
            key: `hoy-${e.year}-${page.title}`, emoji: '📅', topic: 'Un día como hoy',
            title: `Un ${new Date().toLocaleDateString('es-AR', { day: 'numeric', month: 'long' })} de ${e.year}`,
            text: e.text, coord: [page.coordinates!.lon, page.coordinates!.lat] as [number, number], zoom: 6,
            wiki: page.normalizedtitle ?? page.title.replace(/_/g, ' '), source: 'Wikipedia',
          }
        })
    },
  },
]

const seenKeys = new Set<string>()

/** Una curiosidad al azar (evita repetir las ya vistas en la sesión). Prueba de a tres fuentes a la vez
 * y se queda con la primera que responda, así una consulta lenta no frena todo. */
export async function randomCuriosity(): Promise<Curiosity | null> {
  const idx = await loadCountries()
  const order = shuffle(GENERATORS)
  for (let i = 0; i < order.length; i += 3) {
    const batch = order.slice(i, i + 3).map(async (gen) => {
      const items = (await gen.run(idx)).filter((c) => !seenKeys.has(c.key))
      if (!items.length) throw new Error('nada nuevo')
      return items
    })
    try {
      const items = await Promise.any(batch)
      const c = pick(items)
      seenKeys.add(c.key)
      return c
    } catch {
      // ninguna de las tres respondió: probamos con las siguientes
    }
  }
  return null
}

/** Curiosidades relacionadas con un país (para su ficha). */
export async function curiositiesFor(countryId: string): Promise<Curiosity[]> {
  const idx = await loadCountries()
  const quick = GENERATORS.filter((g) => ['varias-capitales', 'nombre', 'vecinos-sorpresa', 'sin-mar', 'capital-alta', 'vecinos-record'].includes(g.id))
  const results = await Promise.allSettled(quick.map((g) => g.run(idx)))
  return results.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).filter((c) => c.countries?.includes(countryId) && (c.countries?.length ?? 0) <= 3)
}

export const CURIOSITY_TOPICS = Array.from(new Set(GENERATORS.map((g) => `${g.emoji} ${g.topic}`)))
