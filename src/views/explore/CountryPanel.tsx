import { useEffect, useMemo, useState } from 'react'
import { navigate, useStore, type Panel } from '../../store'
import { ErrorNote, Fact, Spinner, Tabs, useAsync, WikiCard } from '../../components/ui'
import { fitBoundsOf, flagUrl, hasFlag, loadCountries } from '../../lib/geo'
import { countryFacts } from '../../lib/wikidata'
import { curiositiesFor } from '../../lib/curiosities'
import { kindLabel, loadAdmin1, loadAdmin2In, type Province } from '../../lib/admin1'
import { capitalize, fmtArea, fmtInt, fmtPopulation, fmtWikidataDate } from '../../lib/text'
import { play } from '../../lib/sound'
import { fitBounds, flyTo, focusCountry, pulseAt, selectCountry, setData } from '../../map/core'
import { geoBounds } from 'd3-geo'
import { Timeline } from './Timeline'
import { prefetchTimeline } from '../../lib/timeline'

type CountryPanelState = Extract<Panel, { kind: 'country' }>

export function CountryPanel({ panel }: { panel: CountryPanelState }) {
  const openPanel = useStore((s) => s.openPanel)
  const { data: idx } = useAsync(() => loadCountries(), [])
  const f = idx?.byId.get(panel.id)
  const tab = panel.tab ?? 'resumen'
  useEffect(() => {
    void selectCountry(panel.id)
  }, [panel.id])
  // Si la línea de tiempo del país viene precargada, se baja ya (pesa poco) para que Historia abra al instante.
  const qid = idx?.byId.get(panel.id)?.properties.qid
  useEffect(() => {
    if (qid) prefetchTimeline(qid)
  }, [qid])
  if (!idx) return <Spinner />
  if (!f) return <ErrorNote text="No encontré ese país." />
  const p = f.properties
  return (
    <div>
      <div className="flex items-start gap-3 pr-10">
        {hasFlag(p.iso2) && (
          <img src={flagUrl(p.iso2, 160)} alt={`Bandera de ${p.name}`} className="mt-1 h-12 w-auto rounded-md border border-white/10 shadow-lg animate-pop" />
        )}
        <div className="min-w-0">
          <h2 className="font-display text-3xl font-bold leading-tight text-white">{p.name}</h2>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {p.continents.map((c) => (
              <span key={c} className="chip bg-mar/15 text-mar">{c}</span>
            ))}
            {p.sovereign ? (
              <span className="chip bg-selva/15 text-selva">Estado soberano</span>
            ) : (
              <span className="chip bg-sol/15 text-sol">Territorio · {p.sovereignOf}</span>
            )}
          </div>
        </div>
      </div>
      <div className="mt-4">
        <Tabs
          tabs={[
            { id: 'resumen', label: '📋 Resumen' },
            { id: 'provincias', label: '🧩 Divisiones' },
            { id: 'historia', label: '📜 Historia' },
          ]}
          value={tab}
          onChange={(t) => openPanel({ ...panel, tab: t, provinceKey: undefined })}
        />
      </div>
      <div className="mt-4">
        {tab === 'resumen' && <Summary id={p.id} />}
        {tab === 'provincias' && <Provinces id={p.id} provinceKey={panel.provinceKey} />}
        {tab === 'historia' && <Timeline countryQid={p.qid} countryName={p.name} />}
      </div>
    </div>
  )
}

function Summary({ id }: { id: string }) {
  const openPanel = useStore((s) => s.openPanel)
  const { data: idx } = useAsync(() => loadCountries(), [])
  const f = idx?.byId.get(id)
  const qid = f?.properties.qid ?? ''
  const { data: facts, loading, error } = useAsync(() => (qid ? countryFacts(qid) : Promise.reject(new Error('sin datos'))), [qid])
  const { data: curiosities } = useAsync(() => curiositiesFor(id), [id])
  const neighbors = useMemo(
    () =>
      Array.from(idx?.neighbors.get(id) ?? [])
        .map((n) => idx!.byId.get(n)!)
        .filter(Boolean)
        .sort((a, b) => a.properties.name.localeCompare(b.properties.name, 'es')),
    [idx, id],
  )
  if (!f) return null
  return (
    <div className="space-y-4">
      {loading && <Spinner label="Consultando Wikidata…" />}
      {error && !loading && <ErrorNote />}
      {facts && (
        <div className="grid grid-cols-2 gap-2 animate-fade-up">
          {facts.capitals.length > 0 && (
            <Fact label={facts.capitals.length > 1 ? 'Capitales' : 'Capital'} icon="🏛️">
              {facts.capitals.map((c, i) => (
                <button
                  key={c.name}
                  className="hover:text-mar hover:underline"
                  onClick={() => {
                    if (!c.coord) return
                    void flyTo(c.coord, 10)
                    void pulseAt(c.coord)
                  }}
                >
                  {c.name}
                  {i < facts.capitals.length - 1 ? ', ' : ''}
                </button>
              ))}
            </Fact>
          )}
          {facts.population && (
            <Fact label={`Población${facts.population.year ? ` (${facts.population.year})` : ''}`} icon="👥">
              {fmtPopulation(facts.population.value)}
            </Fact>
          )}
          {facts.areaKm2 && <Fact label="Superficie" icon="📐">{fmtArea(facts.areaKm2)}</Fact>}
          {facts.population && facts.areaKm2 && (
            <Fact label="Densidad" icon="🧮">{fmtInt(facts.population.value / facts.areaKm2)} hab/km²</Fact>
          )}
          {facts.languages.length > 0 && <Fact label="Idiomas oficiales" icon="🗣️">{facts.languages.slice(0, 4).map(capitalize).join(', ')}</Fact>}
          {facts.currencies.length > 0 && <Fact label="Moneda" icon="💰">{facts.currencies.slice(0, 2).map(capitalize).join(', ')}</Fact>}
          {facts.demonym && <Fact label="Gentilicio" icon="🙋">{facts.demonym}</Fact>}
          {facts.drivingSide && <Fact label="Se maneja por la" icon="🚗">{facts.drivingSide}</Fact>}
          {facts.highest && (
            <Fact label="Punto más alto" icon="🏔️">
              {facts.highest.name}
              {facts.highest.elevation !== undefined && ` · ${fmtInt(facts.highest.elevation)} m`}
            </Fact>
          )}
          {facts.lowest && (
            <Fact label="Punto más bajo" icon="🕳️">
              {facts.lowest.name}
              {facts.lowest.elevation !== undefined && ` · ${fmtInt(facts.lowest.elevation)} m`}
            </Fact>
          )}
          {facts.utcOffsets.length > 0 && (
            <Fact label={facts.utcOffsets.length > 1 ? `Husos horarios (${facts.utcOffsets.length})` : 'Huso horario'} icon="🕒">
              {facts.utcOffsets.length > 3 ? `${facts.utcOffsets[0]} a ${facts.utcOffsets[facts.utcOffsets.length - 1]}` : facts.utcOffsets.join(', ')}
            </Fact>
          )}
          {facts.inception && <Fact label="Desde" icon="🎂">{fmtWikidataDate(facts.inception)}</Fact>}
          {facts.namedAfter.length > 0 && (
            <div className="col-span-2">
              <Fact label="Su nombre viene de" icon="🔤">{facts.namedAfter.join(', ')}</Fact>
            </div>
          )}
        </div>
      )}

      {neighbors.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs uppercase tracking-wide text-slate-400">Limita por tierra con ({neighbors.length})</p>
          <div className="flex flex-wrap gap-1.5">
            {neighbors.map((n) => (
              <button
                key={n.properties.id}
                onClick={async () => {
                  play('click')
                  openPanel({ kind: 'country', id: n.properties.id })
                  const b = idx!.bounds.get(n.properties.id)
                  if (b) void fitBounds(fitBoundsOf(b))
                }}
                className="chip bg-white/5 text-slate-200 hover:bg-mar/20 hover:text-white"
              >
                {hasFlag(n.properties.iso2) && <img src={flagUrl(n.properties.iso2, 40)} alt="" className="h-3 rounded-sm" />}
                {n.properties.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {curiosities && curiosities.length > 0 && (
        <div className="space-y-2">
          {curiosities.slice(0, 3).map((c) => (
            <div key={c.key} className="rounded-2xl border border-sol/25 bg-sol/10 p-3 animate-fade-up">
              <p className="text-sm font-bold text-sol">
                {c.emoji} {c.title}
              </p>
              <p className="mt-1 text-sm text-slate-200">{c.text}</p>
              <p className="mt-1 text-[10px] uppercase tracking-wide text-slate-500">Fuente: {c.source}</p>
            </div>
          ))}
        </div>
      )}

      <WikiCard title={facts?.article ?? f.properties.name} compact />

      <div className="flex flex-wrap gap-2 pt-1">
        <button className="btn-ghost" onClick={() => openPanel({ kind: 'country', id, tab: 'provincias' })}>
          🧩 Ver divisiones
        </button>
        <button className="btn-ghost" onClick={() => navigate('jugar', `provincias:${f.properties.iso3}`)}>
          🎮 Jugar con sus provincias
        </button>
      </div>
    </div>
  )
}

function Provinces({ id, provinceKey }: { id: string; provinceKey?: string }) {
  const openPanel = useStore((s) => s.openPanel)
  const panel = useStore((s) => s.panel)
  const { data: idx } = useAsync(() => loadCountries(), [])
  const f = idx?.byId.get(id)
  const { data, loading } = useAsync(() => (f ? loadAdmin1(f.properties.iso3, f.properties.qid) : Promise.resolve(null)), [f?.properties.iso3])
  const [filter, setFilter] = useState('')

  useEffect(() => {
    if (!data) return
    setData('admin1', data.shapes)
    setData('admin1-labels', data.labels)
    setData('admin1-capitals', data.capitals)
    setData('admin2', null)
    setData('admin2-labels', null)
    void focusCountry(id)
    const b = idx?.bounds.get(id)
    if (b && !provinceKey) void fitBounds(fitBoundsOf(b), { sound: false })
    return () => {
      void focusCountry(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  const selected = data?.provinces.find((p) => p.key === provinceKey)
  useEffect(() => {
    if (!selected) return
    const [[w, s], [e, n]] = geoBounds(selected.feature)
    void fitBounds([[w, s], [e, n]], { maxZoom: 8 })
  }, [selected])

  if (loading) return <Spinner label="Buscando límites y capitales…" />
  if (!data || !data.provinces.length) return <ErrorNote text="No encontré divisiones internas para este país." />

  if (selected) {
    return (
      <div className="space-y-3 animate-fade-up">
        <button className="text-xs font-semibold text-mar hover:underline" onClick={() => panel?.kind === 'country' && openPanel({ ...panel, provinceKey: undefined })}>
          ← Todas las divisiones
        </button>
        <h3 className="font-display text-2xl font-bold text-white">{selected.name}</h3>
        <div className="grid grid-cols-2 gap-2">
          {selected.capital && (
            <Fact label="Capital" icon="🏛️">
              <button
                className="hover:text-mar hover:underline"
                onClick={() => {
                  if (!selected.capitalCoord) return
                  void flyTo(selected.capitalCoord, 11)
                  void pulseAt(selected.capitalCoord)
                }}
              >
                {selected.capital}
              </button>
            </Fact>
          )}
          {selected.population && <Fact label="Población" icon="👥">{fmtPopulation(selected.population)}</Fact>}
        </div>
        <Districts iso3={f!.properties.iso3} province={selected} />
        <WikiCard title={selected.article ?? selected.name} compact />
      </div>
    )
  }

  const list = data.provinces.filter((p) => !filter || p.name.toLowerCase().includes(filter.toLowerCase()))
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <p className="font-display text-lg text-white">
          {data.provinces.length} {kindLabel(data.provinces.length, data.kind)}
        </p>
        <span className="text-[10px] uppercase tracking-wide text-slate-500">geoBoundaries + Wikidata</span>
      </div>
      {data.provinces.length > 10 && <input className="input" placeholder="Filtrar…" value={filter} onChange={(e) => setFilter(e.target.value)} />}
      <ul className="divide-y divide-white/5 overflow-hidden rounded-2xl bg-white/[0.03]">
        {list.map((p) => (
          <li key={p.key}>
            <button
              onClick={() => {
                play('click')
                if (panel?.kind === 'country') openPanel({ ...panel, provinceKey: p.key })
              }}
              className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-white/5"
            >
              <span className="flex items-center gap-2">
                <span className="size-3 rounded-full" style={{ background: String(p.feature.properties?.c ?? '#999') }} />
                <span className="text-sm font-semibold text-white">{p.name}</span>
              </span>
              <span className="text-xs text-slate-400">{p.capital ?? ''}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Departamentos / partidos / condados de una provincia (segundo nivel, a pedido). */
function Districts({ iso3, province }: { iso3: string; province: Province }) {
  const [show, setShow] = useState(false)
  const openPanel = useStore((s) => s.openPanel)
  const { data, loading } = useAsync(() => (show ? loadAdmin2In(iso3, province) : Promise.resolve(null)), [show, province.key])
  useEffect(() => {
    if (!data) return
    // Quedan en el mapa mientras se mira un departamento; se borran al cerrar el panel o cambiar de país.
    setData('admin2', data.shapes)
    setData('admin2-labels', data.labels)
  }, [data])
  if (!show)
    return (
      <button
        className="btn-ghost w-full"
        onClick={() => {
          play('click')
          setShow(true)
        }}
      >
        🔎 Ver sus divisiones internas (departamentos, partidos…)
      </button>
    )
  if (loading) return <Spinner label="Buscando divisiones internas…" />
  if (!data?.items.length) return <p className="text-sm text-slate-400">geoBoundaries no tiene divisiones internas para esta zona.</p>
  return (
    <div className="animate-fade-up">
      <p className="mb-1.5 text-xs uppercase tracking-wide text-slate-400">
        {data.items.length} divisiones internas · geoBoundaries
      </p>
      <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
        {data.items.map((d) => (
          <button
            key={d.key}
            onClick={() => {
              play('open')
              void flyTo(d.center, 9)
              void pulseAt(d.center)
              openPanel({ kind: 'feature', title: d.name, subtitle: province.name, wikiSearch: `${d.name} ${province.name}`, lngLat: d.center, depth: true })
            }}
            className="chip bg-white/5 text-slate-200 hover:bg-mar/20"
          >
            {d.name}
          </button>
        ))}
      </div>
    </div>
  )
}
