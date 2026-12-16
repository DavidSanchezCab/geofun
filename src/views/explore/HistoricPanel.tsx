import { useStore, type Panel } from '../../store'
import { useAsync, WikiCard } from '../../components/ui'
import { loadCountries } from '../../lib/geo'
import { fmtHistYear } from '../../lib/history'
import { play } from '../../lib/sound'

type HistoricState = Extract<Panel, { kind: 'historic' }>

export function HistoricPanel({ panel }: { panel: HistoricState }) {
  const openPanel = useStore((s) => s.openPanel)
  const { data: idx } = useAsync(() => loadCountries(), [])
  const modern = panel.modernId ? idx?.byId.get(panel.modernId) : undefined
  return (
    <div className="space-y-4">
      <div className="pr-10">
        <p className="text-xs uppercase tracking-widest text-coral">En el año {fmtHistYear(panel.year)}</p>
        <h2 className="font-display text-3xl font-bold leading-tight text-white">{panel.nameEs ?? panel.name}</h2>
        {panel.nameEs && panel.nameEs !== panel.name && <p className="text-sm text-slate-400">({panel.name})</p>}
        {panel.partOf && panel.partOf !== panel.name && <p className="mt-1 text-sm text-slate-300">Parte de: {panel.partOf}</p>}
      </div>
      {panel.nameEs ? <WikiCard title={panel.nameEs} compact /> : <WikiCard title={panel.name} lang="en" compact />}
      {modern && (
        <button
          className="btn-primary w-full"
          onClick={() => {
            play('open')
            openPanel({ kind: 'country', id: modern.properties.id, tab: 'historia' })
          }}
        >
          📜 Línea de tiempo de {modern.properties.name}
        </button>
      )}
      <p className="text-xs text-slate-500">
        Fronteras aproximadas del proyecto historical-basemaps: en la antigüedad los límites eran difusos y no siempre hay datos de todas las regiones.
      </p>
    </div>
  )
}
