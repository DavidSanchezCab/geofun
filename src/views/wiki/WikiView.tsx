import { useEffect, useState } from 'react'
import { navigate, useStore } from '../../store'
import { ErrorNote, Fact, SectionTitle, Spinner, useAsync, WikiOffline } from '../../components/ui'
import { CONCEPTS, GROUPS, type LandformGroup } from '../../data/landforms'
import { ConceptDetail } from './ConceptDetail'
import { geosearch, intro, onThisDay, pageImage, pageUrl, searchFullText, searchTitles, sectionParagraphs, sections, summary, type SearchHit } from '../../lib/wiki'
import { entityFacts, type Fact as WdFact } from '../../lib/wikidata'
import { conceptForTypes, itemTypes } from '../../lib/landforms'
import { randomCuriosity, type Curiosity } from '../../lib/curiosities'
import { capitalize, fmtInt, fmtKm, fmtWikidataDate } from '../../lib/text'
import { fmtCoord } from '../../lib/geo'
import { flyTo, pulseAt } from '../../map/core'
import { play } from '../../lib/sound'
import { accentText } from '../../lib/theme'

const GLOSARIO = 'glosario:'

export default function WikiView() {
  const param = useStore((s) => s.param)
  useEffect(() => {
    document.getElementById('wiki-scroll')?.scrollTo({ top: 0 })
  }, [param])
  return (
    <div className="fixed inset-0 z-10 fondo-seccion">
      <div id="wiki-scroll" className="h-full overflow-y-auto px-4 pb-16 pt-24 md:px-8">
        <div className="mx-auto max-w-5xl">
          <WikiSearch />
          <div className="mt-6">
            {!param && <WikiHome />}
            {param?.startsWith(GLOSARIO) && (
              <div className="glass rounded-3xl p-5 md:p-8">
                <button className="mb-3 text-sm font-semibold text-mar hover:underline" onClick={() => navigate('wiki')}>
                  ← Volver
                </button>
                <ConceptDetail key={param} id={param.slice(GLOSARIO.length)} />
              </div>
            )}
            {param && !param.startsWith(GLOSARIO) && <Article key={param} title={param} />}
          </div>
        </div>
      </div>
    </div>
  )
}

function WikiSearch() {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  /** Cómo terminó la última búsqueda sin resultados. Mientras se busca no se dice nada. */
  const [outcome, setOutcome] = useState<'vacio' | 'sin-red' | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    setOutcome(null)
    if (q.trim().length < 2) {
      setHits([])
      return
    }
    let alive = true
    const t = setTimeout(async () => {
      try {
        let r = await searchTitles(q, 8)
        if (!r.length) r = await searchFullText(q, 8)
        if (!alive) return
        setHits(r)
        if (!r.length) setOutcome('vacio')
      } catch {
        if (!alive) return
        setHits([])
        setOutcome('sin-red')
      }
    }, 220)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [q, attempt])
  return (
    <div className="relative">
      <h1 className="mb-3 font-display text-4xl font-bold text-white md:text-5xl">
        La mini <span className="text-gradient">wiki</span>
      </h1>
      <input
        className="input py-3.5 text-lg"
        placeholder="¿Qué querés saber? Uzbekistán, río Danubio, Cabo de Hornos…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && hits[0]) {
            navigate('wiki', hits[0].title)
            setQ('')
          }
        }}
        aria-label="Buscar en la wiki"
      />
      {hits.length > 0 && (
        <ul className="glass absolute z-20 mt-2 w-full overflow-hidden rounded-2xl p-1.5">
          {hits.map((h) => (
            <li key={h.title}>
              <button
                onClick={() => {
                  play('page')
                  navigate('wiki', h.title)
                  setQ('')
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-white/10"
              >
                {h.thumbnail ? <img src={h.thumbnail} alt="" className="size-10 rounded-lg object-cover" /> : <span className="grid size-10 place-items-center rounded-lg bg-white/5">📄</span>}
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-white">{h.title}</span>
                  <span className="block truncate text-xs text-slate-400">{h.description}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {outcome && (
        <div className="glass absolute z-20 mt-2 w-full rounded-2xl p-3">
          {outcome === 'vacio' ? (
            <p className="text-sm text-slate-300" role="status">No encontré nada para «{q.trim()}».</p>
          ) : (
            <WikiOffline onRetry={() => setAttempt((n) => n + 1)} />
          )}
        </div>
      )}
    </div>
  )
}

function WikiHome() {
  const groups = Object.keys(GROUPS) as LandformGroup[]
  return (
    <div className="space-y-10">
      <section>
        <h2 className="font-display text-2xl font-bold text-white">📐 Glosario: ¿cabo o península? ¿golfo o bahía?</h2>
        <p className="mt-1 text-sm text-slate-400">Definiciones de Wikipedia y ejemplos reales de Wikidata, para ver en satélite.</p>
        <div className="mt-4 space-y-5">
          {groups.map((g) => (
            <div key={g}>
              <p className="mb-2 text-xs font-bold uppercase tracking-widest" style={{ color: accentText(GROUPS[g].color) }}>
                {GROUPS[g].label}
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {CONCEPTS.filter((c) => c.group === g).map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      play('page')
                      navigate('wiki', `${GLOSARIO}${c.id}`)
                    }}
                    className="group flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-left transition hover:-translate-y-0.5 hover:border-white/25 hover:bg-white/[0.08]"
                  >
                    <span className="text-xl transition group-hover:scale-125" aria-hidden>
                      {c.emoji}
                    </span>
                    <span className="text-sm font-semibold text-white">{c.wiki.replace(/\s*\(.*\)/, '')}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <Today />
        <Curiosities />
      </div>
    </div>
  )
}

function Today() {
  const { data, loading, error, retry } = useAsync(() => onThisDay(), [])
  const [n, setN] = useState(6)
  const today = new Date().toLocaleDateString('es-AR', { day: 'numeric', month: 'long' })
  const items = (data ?? []).slice().sort((a, b) => b.pages.length - a.pages.length).slice(0, n).sort((a, b) => b.year - a.year)
  return (
    <section className="glass rounded-3xl p-5">
      <h2 className="font-display text-2xl font-bold text-white">📅 Un {today} como hoy</h2>
      <p className="text-xs text-slate-400">De la portada de Wikipedia en español.</p>
      {loading && <Spinner />}
      {error && <div className="mt-3"><WikiOffline onRetry={retry} /></div>}
      <ol className="mt-3 space-y-2">
        {items.map((e, i) => {
          const page = e.pages[0]
          return (
            <li key={i} className="flex gap-3">
              <span className="w-12 shrink-0 font-display text-lg font-bold text-sol">{e.year}</span>
              <span className="text-sm text-slate-200">
                {e.text}{' '}
                {page && (
                  <button className="font-semibold text-mar hover:underline" onClick={() => navigate('wiki', (page.normalizedtitle ?? page.title).replace(/_/g, ' '))}>
                    Leer →
                  </button>
                )}
              </span>
            </li>
          )
        })}
      </ol>
      {data && data.length > n && (
        <button className="btn-ghost mt-3" onClick={() => setN((x) => x + 6)}>
          Ver más
        </button>
      )}
    </section>
  )
}

function Curiosities() {
  const [items, setItems] = useState<Curiosity[]>([])
  const [busy, setBusy] = useState(false)
  const more = async (count: number) => {
    setBusy(true)
    const got: Curiosity[] = []
    for (let i = 0; i < count; i++) {
      const c = await randomCuriosity()
      if (c) got.push(c)
    }
    setItems((prev) => [...prev, ...got])
    setBusy(false)
  }
  useEffect(() => {
    void more(4)
  }, [])
  return (
    <section className="glass rounded-3xl p-5">
      <h2 className="font-display text-2xl font-bold text-white">🎲 ¿Sabías que…?</h2>
      <p className="text-xs text-slate-400">Armadas en el momento con datos de Wikidata, Wikipedia y Natural Earth.</p>
      <div className="mt-3 space-y-2">
        {items.map((c) => (
          <div key={c.key} className="rounded-2xl border border-sol/20 bg-sol/5 p-3 animate-fade-up">
            <p className="text-sm font-bold text-sol">
              {c.emoji} {c.title}
            </p>
            <p className="mt-1 text-sm text-slate-200">{c.text}</p>
            {c.wiki && (
              <button className="mt-1 text-xs font-semibold text-mar hover:underline" onClick={() => navigate('wiki', c.wiki!)}>
                Leer más →
              </button>
            )}
          </div>
        ))}
        {busy && <Spinner label="Buscando datos curiosos…" />}
      </div>
      <button className="btn-ghost mt-3" disabled={busy} onClick={() => void more(3)}>
        🎲 Más curiosidades
      </button>
    </section>
  )
}

function fmtFact(f: WdFact): string {
  if (f.kind === 'quantity') {
    const n = Number(f.values[0])
    return `${Number.isInteger(n) ? fmtInt(n) : n.toLocaleString('es-AR', { maximumFractionDigits: 2 })}${f.unit ? ` ${f.unit}` : ''}`
  }
  if (f.kind === 'time') return f.values.map(fmtWikidataDate).join(', ')
  return f.values.map(capitalize).join(', ')
}

function Article({ title }: { title: string }) {
  const setLens = useStore((s) => s.setLens)
  const openPanel = useStore((s) => s.openPanel)
  const { data: sum, loading, error, retry } = useAsync(() => summary(title), [title])
  const { data: text } = useAsync(() => intro(sum?.title ?? title), [sum?.title])
  const qid = sum?.wikibase_item
  const { data: wd } = useAsync(() => (qid ? entityFacts(qid) : Promise.resolve(null)), [qid])
  const { data: concept } = useAsync(async () => (qid ? conceptForTypes((await itemTypes(qid)).map((t) => t.qid)) : null), [qid])
  const { data: secs } = useAsync(() => sections(sum?.title ?? title), [sum?.title])
  const coord: [number, number] | null = sum?.coordinates ? [sum.coordinates.lon, sum.coordinates.lat] : (wd?.coord ?? null)
  const { data: near } = useAsync(() => (coord ? geosearch(coord[1], coord[0], 10000, 7) : Promise.resolve([])), [coord?.join()])
  const [openSec, setOpenSec] = useState<string | null>(null)

  if (loading) return <Spinner label="Abriendo el artículo…" />
  if (error) return <WikiOffline onRetry={retry} />
  if (!sum) return <ErrorNote text={`No encontré «${title}» en Wikipedia.`} />
  const img = pageImage(sum)
  const content = (secs ?? []).filter((s) => s.level === '2' && !/v[eé]ase|referencias|notas|bibliograf|enlaces|fuentes/i.test(s.line))

  return (
    <article className="glass overflow-hidden rounded-3xl animate-fade-up">
      {img && <img src={img} alt="" className="max-h-80 w-full object-cover" />}
      <div className="p-5 md:p-8">
        <p className="text-xs font-bold uppercase tracking-widest text-mar">{sum.description ?? 'Wikipedia'}</p>
        <h1 className="mt-1 font-display text-4xl font-bold text-white">{sum.title}</h1>

        <div className="mt-4 flex flex-wrap gap-2">
          {coord && (
            <button
              className="btn-primary"
              onClick={() => {
                play('whoosh')
                navigate('explorar')
                setLens('satelite')
                void flyTo(coord, 9)
                void pulseAt(coord)
                openPanel({ kind: 'feature', title: sum.title, qid, wikiTitle: sum.title, lngLat: coord, depth: true })
              }}
            >
              🛰️ Ver en el mapa
            </button>
          )}
          {concept && (
            <button className="btn-ghost" onClick={() => navigate('wiki', `${GLOSARIO}${concept.id}`)}>
              {concept.emoji} Glosario: {concept.wiki.replace(/\s*\(.*\)/, '').toLowerCase()}
            </button>
          )}
          <a className="btn-ghost" href={pageUrl(sum.title)} target="_blank" rel="noreferrer">
            Wikipedia ↗
          </a>
        </div>

        <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_300px]">
          <div className="prose-geo">
            {(text ?? sum.extract)
              .split('\n')
              .filter((p) => p.trim())
              .map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            {content.length > 0 && (
              <div className="mt-6">
                <SectionTitle emoji="📑">Seguí leyendo</SectionTitle>
                <div className="flex flex-wrap gap-1.5">
                  {content.map((s) => (
                    <button
                      key={s.index}
                      onClick={() => {
                        play('page')
                        setOpenSec(openSec === s.index ? null : s.index)
                      }}
                      className={`chip px-3 py-1 text-xs ${openSec === s.index ? 'bg-mar/30 text-white' : 'bg-white/5 text-slate-200 hover:bg-white/10'}`}
                    >
                      {s.line}
                    </button>
                  ))}
                </div>
                {openSec && <SectionText title={sum.title} index={openSec} />}
              </div>
            )}
          </div>
          <aside className="space-y-2">
            {wd?.facts.map((f) => (
              <Fact key={f.prop} label={capitalize(f.label)}>
                {fmtFact(f)}
              </Fact>
            ))}
            {coord && <Fact label="Coordenadas">{fmtCoord(coord)}</Fact>}
            {near && near.filter((n) => n.title !== sum.title).length > 0 && (
              <div className="rounded-2xl bg-white/[0.04] p-3">
                <p className="mb-1 text-[11px] uppercase tracking-wide text-slate-400">Cerca de acá</p>
                {near
                  .filter((n) => n.title !== sum.title)
                  .map((n) => (
                    <button key={n.title} onClick={() => navigate('wiki', n.title)} className="flex w-full justify-between py-1 text-left text-sm text-slate-200 hover:text-mar">
                      <span className="truncate">{n.title}</span>
                      <span className="ml-2 shrink-0 text-xs text-slate-500">{fmtKm(n.dist / 1000)}</span>
                    </button>
                  ))}
              </div>
            )}
            {qid && <p className="pt-1 text-[10px] uppercase tracking-wide text-slate-500">Datos: Wikidata {qid}</p>}
          </aside>
        </div>
      </div>
    </article>
  )
}

function SectionText({ title, index }: { title: string; index: string }) {
  const { data, loading, error, retry } = useAsync(() => sectionParagraphs(title, index, 6), [title, index])
  if (loading) return <Spinner />
  if (error) return <div className="mt-3"><WikiOffline onRetry={retry} /></div>
  return (
    <div className="mt-3 rounded-2xl bg-white/[0.04] p-4 animate-fade-up">
      {(data ?? []).map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      {data && !data.length && <p className="text-slate-400">Esta sección no tiene texto corrido (puede ser una tabla o una lista).</p>}
    </div>
  )
}
