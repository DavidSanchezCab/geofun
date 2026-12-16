import { useEffect, useMemo, useRef, useState } from 'react'
import { ErrorNote, SectionTitle, Spinner, useAsync, WikiCard } from '../../components/ui'
import { countryFacts, countryTimeline, EVENT_TYPES, type HistEvent } from '../../lib/wikidata'
import { sectionParagraphs, sections } from '../../lib/wiki'
import { centuryOf, fmtWikidataDate } from '../../lib/text'
import { play } from '../../lib/sound'
import { flyTo, pulseAt, setPins } from '../../map/core'
import { distanceToFeatureKm, loadCountries } from '../../lib/geo'

/** Secciones de Wikipedia que no son parte del relato (notas, bibliografía…). */
const NOT_CONTENT = /v[eé]ase tambi[eé]n|referencias|notas|bibliograf|enlaces externos|fuentes|lecturas|galer[ií]a/i

export const PIN_EVENT = 'geofun:pin'

export function Timeline({ countryQid, countryName, countryId }: { countryQid: string; countryName: string; countryId: string }) {
  const { data: facts } = useAsync(() => countryFacts(countryQid), [countryQid])
  const { data: events, loading, error } = useAsync(async () => {
    const idx = await loadCountries()
    const f = idx.byId.get(countryId)
    // Un hecho de un estado anterior cuenta si pasó dentro del país actual o a menos de 150 km (batallas navales, costas).
    return countryTimeline(countryQid, f ? (c) => distanceToFeatureKm(c, f) < 150 : undefined)
  }, [countryQid, countryId])
  const [open, setOpen] = useState<string | null>(null)
  const listRef = useRef<HTMLOListElement>(null)

  // Todos los hechos con lugar conocido, marcados en el mapa.
  useEffect(() => {
    if (!events) return
    setPins(
      events
        .filter((e) => e.coord)
        .map((e) => ({ coord: e.coord!, color: EVENT_TYPES[e.type]?.color ?? '#fbbf24', r: 5, id: e.qid, label: '' })),
    )
    return () => setPins([])
  }, [events])

  // Si tocan un punto en el mapa, se abre ese hecho en la lista.
  useEffect(() => {
    const onPin = (ev: Event) => {
      const qid = (ev as CustomEvent<string>).detail
      setOpen(qid)
      requestAnimationFrame(() => listRef.current?.querySelector(`[data-qid="${qid}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
    }
    window.addEventListener(PIN_EVENT, onPin)
    return () => window.removeEventListener(PIN_EVENT, onPin)
  }, [])

  const centuries = useMemo(() => {
    const map = new Map<string, HistEvent[]>()
    for (const e of events ?? []) {
      const c = centuryOf(e.year)
      map.set(c, [...(map.get(c) ?? []), e])
    }
    return Array.from(map.entries())
  }, [events])

  const max = Math.max(1, ...centuries.map(([, list]) => list.length))

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-display text-xl font-bold text-white">Línea de tiempo</h3>
        <p className="text-xs text-slate-400">Hechos más conocidos de {countryName} y de lo que pasó en su territorio antes de que existiera (Wikidata).</p>
      </div>

      {facts?.historyArticle && <Eras title={facts.historyArticle} />}

      {loading && <Spinner label="Armando la línea de tiempo…" />}
      {error && <ErrorNote />}
      {events && events.length === 0 && <p className="text-sm text-slate-400">Wikidata no tiene hechos fechados para este país.</p>}

      {centuries.length > 1 && (
        <div className="flex h-16 items-end gap-1 rounded-2xl bg-white/[0.03] p-2" aria-label="Cantidad de hechos por siglo">
          {centuries.map(([c, list]) => (
            <button
              key={c}
              title={`${c}: ${list.length}`}
              onClick={() => listRef.current?.querySelector(`[data-century="${c}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="flex-1 rounded-t-md bg-linear-to-t from-coral/60 to-sol/80 transition hover:brightness-125"
              style={{ height: `${Math.max(12, (list.length / max) * 100)}%` }}
            />
          ))}
        </div>
      )}

      <ol ref={listRef} className="relative space-y-1 border-l-2 border-white/10 pl-4">
        {centuries.map(([century, list]) => (
          <li key={century} data-century={century}>
            <p className="-ml-[25px] mb-1 mt-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
              <span className="size-3 rounded-full border-2 border-ink-800 bg-slate-500" />
              {century}
            </p>
            <ul className="space-y-1">
              {list.map((e) => {
                const t = EVENT_TYPES[e.type]
                const isOpen = open === e.qid
                return (
                  <li key={e.qid} data-qid={e.qid}>
                    <button
                      onClick={() => {
                        play('tick')
                        setOpen(isOpen ? null : e.qid)
                        if (!isOpen && e.coord) {
                          void flyTo(e.coord, 6, { sound: false })
                          void pulseAt(e.coord)
                        }
                      }}
                      className={`relative flex w-full items-start gap-2 rounded-xl px-2 py-1.5 text-left transition ${isOpen ? 'bg-white/10' : 'hover:bg-white/5'}`}
                    >
                      <span className="absolute -left-[23px] top-3 size-2.5 rounded-full" style={{ background: t?.color ?? '#a78bfa' }} />
                      <span className="mt-0.5 text-base" aria-hidden>{t?.icon ?? '⭐'}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-white">{e.name}</span>
                        <span className="block text-xs text-slate-400">
                          {fmtWikidataDate(e.date)}
                          {e.typeLabel && ` · ${e.typeLabel}`}
                          {e.coord && ' · 📍'}
                        </span>
                      </span>
                    </button>
                    {isOpen && (
                      <div className="mb-2 ml-2 mt-1 rounded-2xl bg-ink-950/40 p-3">
                        <WikiCard title={e.article ?? e.name} compact />
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  )
}

function Eras({ title }: { title: string }) {
  const { data: secs } = useAsync(() => sections(title), [title])
  const [open, setOpen] = useState<string | null>(null)
  const eras = (secs ?? []).filter((s) => s.level === '2' && !NOT_CONTENT.test(s.line))
  if (!eras.length) return null
  return (
    <div>
      <SectionTitle emoji="🧭">Grandes etapas</SectionTitle>
      <p className="-mt-1 mb-2 text-xs text-slate-400">Según el artículo «{title}» de Wikipedia.</p>
      <div className="flex flex-wrap gap-1.5">
        {eras.map((s) => (
          <button
            key={s.index}
            onClick={() => {
              play('tick')
              setOpen(open === s.index ? null : s.index)
            }}
            className={`chip px-3 py-1 text-xs ${open === s.index ? 'bg-coral/30 text-white' : 'bg-white/5 text-slate-200 hover:bg-white/10'}`}
          >
            {s.line}
          </button>
        ))}
      </div>
      {open && <EraText title={title} index={open} />}
    </div>
  )
}

function EraText({ title, index }: { title: string; index: string }) {
  const { data, loading } = useAsync(() => sectionParagraphs(title, index, 2), [title, index])
  if (loading) return <Spinner />
  return (
    <div className="prose-geo mt-3 rounded-2xl bg-white/[0.04] p-3 text-sm animate-fade-up">
      {(data ?? []).map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </div>
  )
}
