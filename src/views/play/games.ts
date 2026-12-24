// Juegos: cada uno arma sus preguntas con datos que se consultan en el momento.
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { geoArea, geoBounds, geoCentroid } from 'd3-geo'
import type { Feature, FeatureCollection, Geometry } from 'geojson'
import { distanceKm, distanceToFeatureKm, fitBoundsOf, flagUrl, hasFlag, homeCountry, loadCountries, NE, type CountryFeature } from '../../lib/geo'
import { loadAdmin1 } from '../../lib/admin1'
import { cityRivers, eswikiTitles, famousEvents, flagQids, subdivisions } from '../../lib/wikidata'
import { conceptQids, examplesOf } from '../../lib/landforms'
import { CONCEPTS, CONCEPT_BY_ID, PLAYABLE_GROUPS } from '../../data/landforms'
import { cachedJson, DAY, withTimeout } from '../../lib/cache'
import { fmtYear, normalize, pick, sample, shuffle } from '../../lib/text'
import { clearFeatureFlags, fitBounds, flyTo, focusCountry, pulseAt, setData, setFeatureFlag, setPins, setQuizLine } from '../../map/core'
import type { Lens } from '../../store'

export interface Question {
  key: string
  kind: 'map' | 'text' | 'year'
  prompt: string
  detail?: string
  image?: string
  options?: string[] // para responder eligiendo
  accepted?: string[] // para responder escribiendo
  rivals?: string[] // los otros nombres posibles: escribir uno de ellos no se toma como error de tipeo
  answer: string
  year?: number
  yearRange?: [number, number]
  wiki?: string
  hitLayers?: string[]
  /** Evalúa un clic en el mapa: si acertó y, si no, a qué distancia quedó. */
  evaluate?: (f: MapGeoJSONFeature | undefined, lngLat: [number, number]) => { ok: boolean; guess?: string; km?: number }
  /** Si este lugar del mapa es la respuesta: sirve para aceptar un toque que cayó cerca. */
  isTarget?: (f: MapGeoJSONFeature) => boolean
  /** Qué mostrar en el mapa al responder: dónde está la respuesta (y su nombre, si el mapa no lo muestra). */
  reveal?: { bounds: [[number, number], [number, number]]; label: [number, number]; name?: string }
  onShow?: () => void
  onReveal?: (ok: boolean) => void
  hints?: string[]
}

export interface GameDef {
  id: string
  title: string
  emoji: string
  color: string
  desc: string
  lens: Lens
  labels: boolean // si se ven los nombres en el mapa durante la pregunta (al responder se muestran siempre)
  hover?: string[] // capas que se resaltan al pasar el mouse
  textModes?: boolean // admite escribir o elegir
  filters?: (param?: string) => Promise<{ id: string; label: string }[]>
  make: (opts: { count: number; filter: string; param?: string }) => Promise<Question[]>
  source: string
  loadingText?: string
}

/** Ejecuta tareas con un máximo de `limit` a la vez (para no saturar Wikidata). */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}

/** La respuesta y n-1 distractores distintos entre sí (dos países pueden tener una capital con el mismo nombre). */
const optionsFrom = (correct: string, pool: string[], n = 4) =>
  shuffle([correct, ...sample(Array.from(new Set(pool)).filter((x) => normalize(x) !== normalize(correct)), n - 1)])

/** El mapa trae algún nombre con un punto de más («mar de Chukotka.»). */
const seaName = (raw: string) => raw.replace(/[\s.]+$/, '')

/** Letras de un nombre, sin contar espacios ni guiones («Costa Rica» tiene 9). */
const letters = (name: string) => name.replace(/[\s\-'’.]/g, '').length

function countryPool(all: CountryFeature[], filter: string) {
  return filter === 'todos' ? all : all.filter((f) => f.properties.continents.includes(filter))
}

/** Cuánto se espera un dato que solo sirve para la ficha de después de responder. */
const ARTICLE_TIMEOUT_MS = 5000

/** Si Wikidata no contesta a tiempo se juega sin ficha: mejor eso que abrir por el nombre el artículo equivocado. */
const articlesFor = (qids: string[]) => withTimeout(eswikiTitles(qids), ARTICLE_TIMEOUT_MS).catch(() => new Map<string, string>())

async function continentFilters() {
  const idx = await loadCountries()
  return [{ id: 'todos', label: '🌍 Todo el mundo' }, ...idx.continents.map((c) => ({ id: c, label: c }))]
}

function boundsOf(f: Feature<Geometry> | FeatureCollection): [[number, number], [number, number]] {
  const [[w, s], [e, n]] = geoBounds(f)
  return fitBoundsOf([w, s, e, n])
}

function fitCountry(f: Feature<Geometry>, maxZoom = 5) {
  void fitBounds(boundsOf(f), { maxZoom, sound: false })
}

/** Lo que queda de mapa debajo del cartel de la pregunta (antes de responder no hay nada abajo). */
function askArea() {
  const desktop = window.innerWidth > 900
  return { top: desktop ? 290 : 280, bottom: 24, left: desktop ? 80 : 24, right: desktop ? 80 : 24 }
}

// ---------------------------------------------------------------------------

export const GAMES: GameDef[] = [
  {
    id: 'donde',
    title: '¿Dónde queda?',
    emoji: '📍',
    color: '#38bdf8',
    desc: 'Te digo un país y lo tocás en el globo. Sin nombres en el mapa.',
    lens: 'geografia',
    labels: false,
    hover: ['countries-hit'],
    filters: continentFilters,
    source: 'Natural Earth + Wikidata',
    make: async ({ count, filter }) => {
      const idx = await loadCountries()
      const pool = countryPool(idx.quiz, filter)
      const chosen = sample(pool, count)
      const articles = await articlesFor(chosen.map((f) => f.properties.qid))
      return chosen.map((f) => {
        const p = f.properties
        const neighbors = Array.from(idx.neighbors.get(p.id) ?? []).map((n) => idx.byId.get(n)?.properties.name).filter(Boolean)
        return {
          key: p.id,
          kind: 'map' as const,
          prompt: `Encontrá: ${p.name}`,
          detail: p.continents.join(' · '),
          answer: p.name,
          wiki: articles.get(p.qid),
          hitLayers: ['countries-hit'],
          hints: [
            p.continents.length ? `Está en ${p.continents.join(' y ')}.` : '',
            neighbors.length ? `Limita con ${neighbors.slice(0, 3).join(', ')}.` : 'No limita por tierra con ningún país.',
            `Empieza con «${p.name[0]}» y tiene ${letters(p.name)} letras.`,
          ].filter(Boolean),
          evaluate: (hit, lngLat) => {
            const id = hit?.properties?.id as string | undefined
            const ok = id === p.id
            if (id) setFeatureFlag('countries', id, 'quiz', ok ? 'ok' : 'bad')
            const km = ok ? 0 : distanceToFeatureKm(lngLat, f)
            if (!ok) setQuizLine(lngLat, geoCentroid(f) as [number, number])
            return { ok, guess: id ? idx.byId.get(id)?.properties.name : undefined, km }
          },
          isTarget: (hit) => hit.properties?.id === p.id,
          reveal: { bounds: boundsOf(f), label: geoCentroid(f) as [number, number] },
          onReveal: () => setFeatureFlag('countries', p.id, 'quiz', 'ok'),
        }
      })
    },
  },
  {
    id: 'capitales',
    title: 'Capitales',
    emoji: '🏛️',
    color: '#a78bfa',
    desc: '¿Cuál es la capital de…? Y al revés: ¿de qué país es esta capital?',
    lens: 'geografia',
    labels: false,
    textModes: true,
    filters: continentFilters,
    source: 'Wikidata',
    make: async ({ count, filter }) => {
      const idx = await loadCountries()
      const pool = countryPool(idx.quiz, filter).filter((f) => f.properties.capitals.length > 0)
      const capitalNames = pool.flatMap((f) => f.properties.capitals.map((c) => c.name))
      const countryNames = pool.map((f) => f.properties.name)
      return sample(pool, count).map((f, i) => {
        const p = f.properties
        const cap = p.capitals[0]
        const reverse = i % 3 === 2
        const goTo = () => {
          const c = cap.coord
          if (c) {
            void flyTo(c, 6, { sound: false })
            void pulseAt(c)
          } else fitCountry(f)
        }
        if (reverse) {
          return {
            key: `${p.id}-r`,
            kind: 'text' as const,
            prompt: `¿De qué país es capital ${cap.name}?`,
            options: optionsFrom(p.name, countryNames),
            accepted: p.alt,
            rivals: countryNames,
            answer: p.name,
            wiki: cap.article,
            onReveal: goTo,
          }
        }
        return {
          key: p.id,
          kind: 'text' as const,
          prompt: `¿Cuál es la capital de ${p.name}?`,
          detail: p.continents.join(' · '),
          image: hasFlag(p.iso2) ? flagUrl(p.iso2, 160) : undefined,
          options: optionsFrom(cap.name, capitalNames),
          accepted: p.capitals.flatMap((c) => c.names),
          rivals: capitalNames,
          answer: p.capitals.map((c) => c.name).join(' / '),
          wiki: cap.article,
          hints: [`Empieza con «${cap.name[0]}».`, `Tiene ${letters(cap.name)} letras.`],
          onReveal: goTo,
        }
      })
    },
  },
  {
    id: 'banderas',
    title: 'Banderas',
    emoji: '🚩',
    color: '#fb7185',
    desc: 'Mirá la bandera y adiviná el país.',
    lens: 'geografia',
    labels: false,
    textModes: true,
    filters: continentFilters,
    source: 'flagcdn + Natural Earth',
    make: async ({ count, filter }) => {
      const idx = await loadCountries()
      const pool = countryPool(idx.quiz, filter).filter((f) => hasFlag(f.properties.iso2))
      const names = pool.map((f) => f.properties.name)
      const chosen = sample(pool, count)
      const qids = chosen.map((f) => f.properties.qid)
      const flags = await withTimeout(flagQids(qids), ARTICLE_TIMEOUT_MS).catch(() => new Map<string, string>())
      const articles = await articlesFor([...flags.values(), ...qids])
      return chosen.map((f) => ({
        key: f.properties.id,
        kind: 'text' as const,
        prompt: '¿De qué país es esta bandera?',
        image: flagUrl(f.properties.iso2, 320),
        options: optionsFrom(f.properties.name, names),
        accepted: f.properties.alt,
        rivals: names,
        answer: f.properties.name,
        // El artículo de la bandera y, si no hay, el del país.
        wiki: articles.get(flags.get(f.properties.qid) ?? '') ?? articles.get(f.properties.qid),
        hints: [`Está en ${f.properties.continents.join(' y ') || 'el mundo'}.`, `Empieza con «${f.properties.name[0]}».`],
        onReveal: () => fitCountry(f),
      }))
    },
  },
  {
    id: 'provincias',
    title: 'Provincias y capitales',
    emoji: '🧩',
    color: '#34d399',
    desc: 'Ubicá provincias (o estados, regiones…) de un país y adiviná sus capitales.',
    lens: 'geografia',
    labels: false,
    hover: ['admin1-fill'],
    textModes: true,
    source: 'geoBoundaries + Wikidata',
    filters: async () => {
      const idx = await loadCountries()
      const home = await homeCountry()
      const list = idx.quiz.slice().sort((a, b) => b.properties.pop - a.properties.pop)
      const ordered = home ? [home, ...list.filter((f) => f !== home)] : list
      return ordered.map((f) => ({ id: f.properties.iso3, label: f.properties.name }))
    },
    make: async ({ count, filter }) => {
      const idx = await loadCountries()
      const f = idx.fc.features.find((x) => x.properties.iso3 === filter)
      if (!f) return []
      const data = await loadAdmin1(f.properties.iso3, f.properties.qid)
      if (!data?.provinces.length) return []
      setData('admin1', data.shapes)
      setData('admin1-labels', null)
      setData('admin1-capitals', null)
      void focusCountry(f.properties.id)
      void fitBounds(boundsOf(f), { maxZoom: 6, sound: false, area: askArea() })
      const withCap = data.provinces.filter((p) => p.capital)
      const capNames = withCap.map((p) => p.capital!)
      // El artículo de cada capital sale de la misma consulta que ya usó loadAdmin1 (queda guardada).
      const subs = await withTimeout(subdivisions(f.properties.qid), ARTICLE_TIMEOUT_MS).catch(() => [])
      const capArticles = new Map(subs.map((s) => [s.qid, s.capitalArticle]))
      return sample(data.provinces, Math.min(count, data.provinces.length)).map((prov, i) => {
        if (i % 2 === 1 && prov.capital) {
          return {
            key: `${prov.key}-cap`,
            kind: 'text' as const,
            prompt: `¿Cuál es la capital de ${prov.name}?`,
            options: optionsFrom(prov.capital, capNames),
            accepted: [prov.capital, ...(prov.capitalAlt ?? [])],
            rivals: capNames,
            answer: prov.capital,
            wiki: capArticles.get(prov.qid ?? ''),
            onShow: () => setFeatureFlag('admin1', prov.key, 'quiz', 'ok'),
            // La provincia puede ser chica o estar lejos (Islas Marianas del Norte): el mapa va hasta ella.
            reveal: { bounds: boundsOf(prov.feature), label: prov.capitalCoord ?? prov.label, name: prov.capital },
          }
        }
        return {
          key: prov.key,
          kind: 'map' as const,
          prompt: `Encontrá: ${prov.name}`,
          detail: f.properties.name,
          answer: prov.name,
          wiki: prov.article ?? prov.name,
          hitLayers: ['admin1-fill'],
          hints: prov.capital ? [`Su capital es ${prov.capital}.`] : [],
          evaluate: (hit, lngLat) => {
            const key = hit?.properties?.key as string | undefined
            const ok = key === prov.key
            if (key) setFeatureFlag('admin1', key, 'quiz', ok ? 'ok' : 'bad')
            if (!ok) setQuizLine(lngLat, prov.label)
            return { ok, guess: data.provinces.find((p) => p.key === key)?.name, km: ok ? 0 : distanceToFeatureKm(lngLat, prov.feature) }
          },
          isTarget: (hit) => hit.properties?.key === prov.key,
          // En el juego no hay nombres de provincias en el mapa: el de la respuesta se pone a mano.
          reveal: { bounds: boundsOf(prov.feature), label: prov.label, name: prov.name },
          onReveal: () => setFeatureFlag('admin1', prov.key, 'quiz', 'ok'),
        }
      })
    },
  },
  {
    id: 'rios',
    title: 'Ríos y ciudades',
    emoji: '🌊',
    color: '#22d3ee',
    desc: '¿Qué río pasa por Roma, Londres o París? Después lo ves desde el satélite.',
    lens: 'satelite',
    labels: false,
    textModes: true,
    source: 'Wikidata',
    make: async ({ count }) => {
      const all = await cityRivers()
      const famous = all.sort((a, b) => b.fame - a.fame).slice(0, 150)
      const rivers = Array.from(new Set(famous.map((c) => c.river)))
      return sample(famous, count).map((c) => ({
        key: c.cityQid,
        kind: 'text' as const,
        prompt: `¿Qué río atraviesa ${c.city}?`,
        detail: c.country,
        options: optionsFrom(c.river, rivers.filter((r) => !c.allRivers.includes(r))),
        accepted: c.allRivers,
        rivals: rivers,
        answer: c.river,
        wiki: c.riverArticle ?? c.river,
        onShow: () => void flyTo(c.coord, 4, { sound: false }),
        onReveal: () => {
          void flyTo(c.coord, 12)
          void pulseAt(c.coord)
        },
      }))
    },
  },
  {
    id: 'accidentes',
    title: '¿Qué es esto?',
    emoji: '🏝️',
    color: '#f59e0b',
    desc: 'Te muestro un lugar desde el satélite: ¿es un cabo, un golfo, un fiordo, un delta…?',
    lens: 'satelite',
    labels: false,
    source: 'Wikidata + Wikipedia',
    loadingText: 'Buscando lugares de ejemplo en Wikidata (la primera vez tarda unos segundos)…',
    make: async ({ count }) => {
      const qids = await conceptQids()
      const playable = CONCEPTS.filter((c) => PLAYABLE_GROUPS.includes(c.group) && qids.has(c.id))
      const chosen = shuffle(playable).slice(0, count + 4)
      // Algún tipo de lugar puede tardar un minuto en Wikidata: se juega con los que llegan a tiempo y ese queda
      // guardado para la próxima.
      const found = await mapLimit(chosen, 4, async (c) => ({ c, ex: await withTimeout(examplesOf(qids.get(c.id)!, { limit: 8 }), 8000).catch(() => []) }))
      const name = (id: string) => (CONCEPT_BY_ID.get(id)?.wiki ?? id).replace(/\s*\(.*\)/, '')
      const out: Question[] = []
      for (const { c: concept, ex } of found) {
        if (out.length >= count || !ex.length) continue
        const e = pick(ex)
        // Las opciones incluyen los conceptos con los que se suele confundir: así es más interesante.
        const distractors = Array.from(new Set([...shuffle(concept.related), ...shuffle(playable.map((p) => p.id))])).filter((id) => id !== concept.id)
        out.push({
          key: e.qid,
          kind: 'text',
          prompt: '¿Qué accidente geográfico estás viendo?',
          detail: 'Mirá bien el satélite',
          options: shuffle([name(concept.id), ...distractors.slice(0, 3).map(name)]),
          accepted: [name(concept.id)],
          answer: `${name(concept.id)}: ${e.name}`,
          wiki: concept.wiki,
          onShow: () => {
            void flyTo(e.coord, e.zoom, { sound: false, duration: 2600 })
            void pulseAt(null)
          },
          onReveal: () => void pulseAt(e.coord),
        })
      }
      return out
    },
  },
  {
    id: 'mares',
    title: 'Mares, golfos y estrechos',
    emoji: '⚓',
    color: '#60a5fa',
    desc: 'Encontrá el Golfo de México, el Estrecho de Ormuz o el Mar Caspio tocando el agua.',
    lens: 'geografia',
    labels: false,
    hover: ['marine-hit'],
    source: 'Natural Earth',
    make: async ({ count }) => {
      type P = { name_es?: string; name?: string; featurecla?: string; scalerank?: number; wikidataid?: string }
      const fc = await cachedJson<{ features: Feature<Geometry, P>[] }>(`${NE}/ne_50m_geography_marine_polys.geojson`, { ttl: 60 * DAY })
      // Una pregunta por nombre: un mar puede venir en varios polígonos («Gran barrera de coral») y vale cualquiera.
      const byName = new Map<string, Feature<Geometry, P>[]>()
      for (const f of fc.features) {
        if (!f.properties.name_es || f.properties.featurecla === 'ocean') continue
        const name = seaName(f.properties.name_es)
        byName.set(name, [...(byName.get(name) ?? []), f])
      }
      const chosen = sample(Array.from(byName), count)
      const articles = await articlesFor(chosen.flatMap(([, parts]) => parts.map((f) => f.properties.wikidataid ?? '')))
      return chosen.map(([name, parts]) => {
        const centers = parts.map((f) => geoCentroid(f) as [number, number])
        const areas = parts.map((f) => geoArea(f))
        const isName = (raw: unknown) => typeof raw === 'string' && seaName(raw) === name
        return {
          key: name,
          kind: 'map' as const,
          prompt: `Encontrá: ${name}`,
          answer: name,
          wiki: parts.map((f) => articles.get(f.properties.wikidataid ?? '')).find(Boolean),
          hitLayers: ['marine-hit'],
          evaluate: (hit, lngLat) => {
            const raw = hit?.properties?.name_es as string | undefined
            const ok = isName(raw)
            if (hit?.id !== undefined) setFeatureFlag('marine', hit.id, 'quiz', ok ? 'ok' : 'bad')
            const center = centers.reduce((a, b) => (distanceKm(lngLat, b) < distanceKm(lngLat, a) ? b : a))
            if (!ok) setQuizLine(lngLat, center)
            return { ok, guess: raw && seaName(raw), km: ok ? 0 : distanceKm(lngLat, center) }
          },
          isTarget: (hit) => isName(hit.properties?.name_es),
          reveal: { bounds: boundsOf({ type: 'FeatureCollection', features: parts }), label: centers[areas.indexOf(Math.max(...areas))] },
        }
      })
    },
  },
  {
    id: 'cuando',
    title: '¿Cuándo pasó?',
    emoji: '⏳',
    color: '#fbbf24',
    desc: 'Batallas, revoluciones y tratados famosos: adiviná el año. Cuanto más cerca, más puntos.',
    lens: 'historia',
    labels: true,
    source: 'Wikidata',
    make: async ({ count }) => {
      const all = (await famousEvents()).filter((e) => e.year >= -500 && e.sitelinks >= 40)
      const repeated = new Set(all.filter((e, i) => all.findIndex((x) => x.name === e.name) !== i).map((e) => e.name))
      const events = all.filter((e) => !repeated.has(e.name)) // "Tratado de París" hubo muchos: mejor no preguntarlo
      return sample(events, count).map((e) => ({
        key: e.qid,
        kind: 'year' as const,
        prompt: e.name,
        detail: [e.typeLabel, e.description].filter(Boolean).join(' · '),
        answer: fmtYear(e.year),
        year: e.year,
        yearRange: [-500, new Date().getFullYear()],
        wiki: e.article ?? e.name,
        onReveal: () => {
          if (e.coord) {
            void flyTo(e.coord, 5)
            void pulseAt(e.coord)
          }
        },
      }))
    },
  },
]

export const GAME_BY_ID = new Map(GAMES.map((g) => [g.id, g]))

/** Limpia todo lo que un juego dejó pintado en el mapa. */
export function clearGameMarks() {
  clearFeatureFlags('countries')
  clearFeatureFlags('admin1')
  clearFeatureFlags('marine')
  setQuizLine(null)
  setPins([])
  void pulseAt(null)
}

export function yearScore(guess: number, truth: number): number {
  return Math.round(100 * Math.exp(-Math.abs(guess - truth) / 25))
}
