import { useEffect, useState } from 'react'
import { useStore } from '../../store'
import { WikiCard } from '../../components/ui'
import { randomCuriosity, type Curiosity } from '../../lib/curiosities'
import { flyTo, pulseAt, selectCountry, setPins } from '../../map/core'
import { loadCountries } from '../../lib/geo'
import { play } from '../../lib/sound'

export function CuriosityPanel({ curiosity: c }: { curiosity: Curiosity }) {
  const openPanel = useStore((s) => s.openPanel)
  const [busy, setBusy] = useState(false)

  // Resalta los países mencionados.
  useEffect(() => {
    let alive = true
    void loadCountries().then((idx) => {
      if (!alive) return
      const ids = c.countries ?? []
      void selectCountry(ids.length === 1 ? ids[0] : null)
      setPins(
        ids.length > 1
          ? ids.flatMap((id) => {
              const f = idx.byId.get(id)
              return f ? [{ coord: [f.properties.labelX, f.properties.labelY] as [number, number], label: f.properties.name, color: '#fbbf24' }] : []
            })
          : [],
      )
    })
    return () => {
      alive = false
      setPins([])
    }
  }, [c])

  const another = async () => {
    setBusy(true)
    play('click')
    const next = await randomCuriosity()
    setBusy(false)
    if (!next) return
    openPanel({ kind: 'curiosity', curiosity: next })
    if (next.coord) {
      void flyTo(next.coord, next.zoom ?? 5)
      void pulseAt(next.coord)
    } else void pulseAt(null)
  }

  return (
    <div className="space-y-4">
      <div className="pr-10">
        <p className="text-xs font-bold uppercase tracking-widest text-sol">
          {c.emoji} ¿Sabías que…? · {c.topic}
        </p>
        <h2 className="mt-1 font-display text-2xl font-bold leading-tight text-white">{c.title}</h2>
      </div>
      <p className="text-base leading-relaxed text-slate-100 animate-fade-up">{c.text}</p>
      <p className="text-[11px] uppercase tracking-wide text-slate-500">Dato armado con {c.source}</p>
      {c.wiki && <WikiCard title={c.wiki} compact />}
      <button className="btn-primary w-full" onClick={() => void another()} disabled={busy}>
        {busy ? 'Buscando…' : '🎲 Otra curiosidad'}
      </button>
    </div>
  )
}
