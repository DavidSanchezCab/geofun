import { useStore, type Panel } from '../../store'
import { Fact, SectionTitle, Spinner, useAsync, WikiCard, WikiOffline } from '../../components/ui'
import { elevationAt } from '../../lib/elevation'
import { conceptForTypes, itemTypes } from '../../lib/landforms'
import { CONCEPT_BY_ID } from '../../data/landforms'
import { countryAt, fmtCoord, loadCountries } from '../../lib/geo'
import { geosearch, searchFullText } from '../../lib/wiki'
import { capitalize, fmtInt, fmtKm } from '../../lib/text'
import { flyTo, pulseAt } from '../../map/core'
import { play } from '../../lib/sound'

type FeatureState = Extract<Panel, { kind: 'feature' }>

export function FeaturePanel({ panel }: { panel: FeatureState }) {
  const openPanel = useStore((s) => s.openPanel)
  const [lng, lat] = panel.lngLat
  const { data: elevation, loading: loadingElev } = useAsync(() => (panel.depth ? elevationAt(lng, lat) : Promise.resolve(null)), [lng, lat])
  const { data: types } = useAsync(() => (panel.qid ? itemTypes(panel.qid) : Promise.resolve([])), [panel.qid])
  const { data: concept } = useAsync(
    async () => (panel.concept ? (CONCEPT_BY_ID.get(panel.concept) ?? null) : types?.length ? conceptForTypes(types.map((t) => t.qid)) : null),
    [panel.concept, types],
  )
  const { data: country } = useAsync(async () => countryAt(await loadCountries(), lng, lat), [lng, lat])
  const { data: wikiTitle, error: searchError, retry: retrySearch } = useAsync(
    async () => panel.wikiTitle ?? (panel.wikiSearch ? ((await searchFullText(panel.wikiSearch, 1))[0]?.title ?? null) : null),
    [panel.wikiTitle, panel.wikiSearch],
  )
  const { data: nearby, loading: loadingNearby, error: nearbyError, retry: retryNearby } = useAsync(() => (panel.wikiTitle || panel.wikiSearch ? Promise.resolve([]) : geosearch(lat, lng, 10000, 8)), [lng, lat, panel.wikiTitle])

  return (
    <div className="space-y-4">
      <div className="pr-10">
        <h2 className="font-display text-2xl font-bold leading-tight text-white">{panel.title}</h2>
        <p className="mt-0.5 text-sm text-slate-400">
          {panel.subtitle ?? (types?.length ? types.slice(0, 2).map((t) => capitalize(t.label)).join(' · ') : fmtCoord(panel.lngLat))}
        </p>
      </div>

      {concept && (
        <button
          onClick={() => {
            play('open')
            openPanel({ kind: 'concept', id: concept.id })
          }}
          className="flex w-full items-center gap-3 rounded-2xl border border-uva/30 bg-uva/10 p-3 text-left hover:bg-uva/20"
        >
          <span className="text-2xl" aria-hidden>{concept.emoji}</span>
          <span className="text-sm">
            <span className="block font-semibold text-white">Glosario: {concept.wiki.replace(/\s*\(.*\)/, '').toLowerCase()}</span>
            <span className="block text-xs text-slate-300">¿Qué es y en qué se diferencia de otros? Tocá para ver el glosario →</span>
          </span>
        </button>
      )}

      <div className="grid grid-cols-2 gap-2">
        {panel.depth && (
          <Fact label={elevation !== null && elevation !== undefined && elevation < 0 ? 'Profundidad del mar' : 'Altura sobre el mar'} icon={elevation !== null && elevation !== undefined && elevation < 0 ? '🤿' : '⛰️'}>
            {loadingElev ? '…' : elevation === null || elevation === undefined ? 'Sin dato' : `${fmtInt(Math.abs(elevation))} m`}
          </Fact>
        )}
        {panel.facts?.map((f) => (
          <Fact key={f.label} label={f.label} icon={f.icon}>{f.value}</Fact>
        ))}
        {country && <Fact label="País" icon="🗺️">{country.properties.name}</Fact>}
        <Fact label="Coordenadas" icon="📍">{fmtCoord(panel.lngLat)}</Fact>
      </div>

      {panel.link && (
        <a href={panel.link.href} target="_blank" rel="noreferrer" className="btn-ghost inline-flex text-sm">
          {panel.link.label} ↗
        </a>
      )}

      {wikiTitle && <WikiCard title={wikiTitle} compact />}
      {searchError && <WikiOffline onRetry={retrySearch} />}

      {!panel.wikiTitle && !panel.wikiSearch && (
        <div>
          <SectionTitle emoji="🧭">Qué hay cerca</SectionTitle>
          {loadingNearby && <Spinner />}
          {nearbyError && <WikiOffline onRetry={retryNearby} />}
          {nearby && nearby.length === 0 && <p className="text-sm text-slate-400">No hay artículos de Wikipedia ubicados a menos de 10 km de este punto.</p>}
          <ul className="space-y-1">
            {(nearby ?? []).map((n) => (
              <li key={n.title}>
                <button
                  onClick={() => {
                    play('open')
                    void flyTo([n.lon, n.lat], 12)
                    void pulseAt([n.lon, n.lat])
                    openPanel({ kind: 'feature', title: n.title, wikiTitle: n.title, lngLat: [n.lon, n.lat], depth: true })
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-white/5"
                >
                  <span className="font-semibold text-white">{n.title}</span>
                  <span className="text-xs text-slate-400">{fmtKm(n.dist / 1000)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
