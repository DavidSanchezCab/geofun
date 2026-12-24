import { CONCEPT_BY_ID, GROUPS } from '../../data/landforms'
import { ErrorNote, SectionTitle, Spinner, useAsync, WikiCard } from '../../components/ui'
import { conceptQids, examplesOf, type Example } from '../../lib/landforms'
import { homeCountry } from '../../lib/geo'
import { summary, thumbnails } from '../../lib/wiki'
import { firstSentences } from '../../lib/text'
import { navigate, useStore } from '../../store'
import { flyTo, pulseAt } from '../../map/core'
import { play } from '../../lib/sound'
import { accentText } from '../../lib/theme'

/** Un concepto del glosario: definición (Wikipedia), con qué no confundirlo y ejemplos reales (Wikidata). */
export function ConceptDetail({ id, compact = false }: { id: string; compact?: boolean }) {
  const concept = CONCEPT_BY_ID.get(id)
  const openPanel = useStore((s) => s.openPanel)
  const { data: qid, loading: loadingQid, error: qidError } = useAsync(async () => (await conceptQids()).get(id) ?? null, [id])
  const { data: famous, loading, error } = useAsync(() => (qid ? examplesOf(qid, { limit: compact ? 4 : 8 }) : Promise.resolve([])), [qid])
  const { data: home } = useAsync(() => homeCountry(), [])
  const { data: local } = useAsync(
    () => (qid && home?.properties.qid ? examplesOf(qid, { country: home.properties.qid, limit: compact ? 3 : 6 }) : Promise.resolve([])),
    [qid, home?.properties.qid],
  )
  if (!concept) return <ErrorNote text="Concepto desconocido." />
  const group = GROUPS[concept.group]
  const name = concept.wiki.replace(/\s*\(.*\)/, '')

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 pr-10">
        <span className="grid size-14 place-items-center rounded-2xl text-3xl shadow-lg" style={{ background: `${group.color}33` }} aria-hidden>
          {concept.emoji}
        </span>
        <div>
          <p className="text-xs font-bold uppercase tracking-widest" style={{ color: accentText(group.color) }}>
            {group.label}
          </p>
          <h2 className="font-display text-3xl font-bold text-white">{name}</h2>
        </div>
      </div>

      <WikiCard title={concept.wiki} compact={compact} />

      {concept.related.length > 0 && (
        <div>
          <SectionTitle emoji="⚖️">No confundir con</SectionTitle>
          <div className="grid gap-2">
            {concept.related.map((rid) => (
              <Related key={rid} id={rid} onOpen={() => openPanel({ kind: 'concept', id: rid })} />
            ))}
          </div>
        </div>
      )}

      <div>
        <SectionTitle emoji="🌍">Ejemplos famosos</SectionTitle>
        {(loading || loadingQid) && <Spinner label="Buscando ejemplos en Wikidata…" />}
        {(error || qidError) && <ErrorNote />}
        {famous && famous.length === 0 && !loading && !loadingQid && !qidError && <p className="text-sm text-slate-400">Wikidata no tiene ejemplos con ubicación para este concepto.</p>}
        <Examples items={famous ?? []} />
      </div>

      {home && local && local.length > 0 && (
        <div>
          <SectionTitle emoji="📍">En {home.properties.name}</SectionTitle>
          <Examples items={local} />
        </div>
      )}
    </div>
  )
}

function Related({ id, onOpen }: { id: string; onOpen: () => void }) {
  const c = CONCEPT_BY_ID.get(id)
  const { data, error } = useAsync(() => (c ? summary(c.wiki) : Promise.resolve(null)), [id])
  if (!c) return null
  return (
    <button onClick={onOpen} className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-left hover:bg-white/[0.08]">
      <p className="text-sm font-bold text-white">
        {c.emoji} {c.wiki.replace(/\s*\(.*\)/, '')}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-slate-300">{data ? firstSentences(data.extract, 200) : error ? 'No pude conectarme a Wikipedia.' : '…'}</p>
    </button>
  )
}

function Examples({ items }: { items: Example[] }) {
  const setLens = useStore((s) => s.setLens)
  const openPanel = useStore((s) => s.openPanel)
  const { data: thumbs } = useAsync(() => thumbnails(items.map((e) => e.article ?? e.name)), [items.map((e) => e.qid).join()])
  return (
    <div className="grid grid-cols-2 gap-2">
      {items.map((e) => {
        const img = thumbs?.get(e.article ?? e.name)
        return (
          <button
            key={e.qid}
            onClick={() => {
              play('open')
              navigate('explorar')
              setLens('satelite')
              void flyTo(e.coord, e.zoom)
              void pulseAt(e.coord)
              openPanel({ kind: 'feature', title: e.name, subtitle: e.country, qid: e.qid, wikiTitle: e.article ?? e.name, lngLat: e.coord, depth: true })
            }}
            className="group overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] text-left hover:border-mar/50"
          >
            <div className="h-20 w-full bg-ink-950/60">
              {img ? <img src={img} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" /> : <div className="grid h-full place-items-center text-2xl">🛰️</div>}
            </div>
            <div className="p-2">
              <p className="truncate text-sm font-semibold text-white">{e.name}</p>
              <p className="truncate text-[11px] text-slate-400">{e.country ?? ' '} · ver en satélite →</p>
            </div>
          </button>
        )
      })}
    </div>
  )
}
