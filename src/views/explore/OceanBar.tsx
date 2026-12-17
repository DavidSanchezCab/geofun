import { useState } from 'react'
import { useStore } from '../../store'
import { BottomDock, useAsync } from '../../components/ui'
import { OCEAN_LAYERS } from '../../data/ocean'
import { CONCEPTS } from '../../data/landforms'
import { latestDate, layerInfo } from '../../lib/ocean'
import { play } from '../../lib/sound'

/** Capas de datos reales del océano (NASA) y conceptos para entender lo que se ve. */
export function OceanBar() {
  const active = useStore((s) => s.oceanLayer)
  const setActive = useStore((s) => s.setOceanLayer)
  const openPanel = useStore((s) => s.openPanel)
  const layer = OCEAN_LAYERS.find((l) => l.id === active)
  const { data: date } = useAsync(() => (layer ? latestDate(layer) : Promise.resolve(null)), [layer?.id])
  const { data: info } = useAsync(() => (layer ? layerInfo(layer) : Promise.resolve(null)), [layer?.id])
  const oceanConcepts = CONCEPTS.filter((c) => c.group === 'oceano')
  const [learn, setLearn] = useState(false)
  return (
    <BottomDock>
      <div className="glass rounded-3xl px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-bold uppercase tracking-wide text-cyan-300">NASA</span>
          {OCEAN_LAYERS.map((l) => (
            <button
              key={l.id}
              onClick={() => {
                play('click')
                setActive(active === l.id ? null : l.id)
              }}
              aria-pressed={active === l.id}
              className={`chip px-2.5 py-1 text-xs ${active === l.id ? 'bg-cyan-400 text-sobre-acento' : 'bg-white/5 text-slate-200 hover:bg-white/10'}`}
            >
              {l.label}
            </button>
          ))}
          <button
            onClick={() => {
              play('click')
              setLearn((x) => !x)
            }}
            aria-expanded={learn}
            className={`chip ml-auto px-2.5 py-1 text-xs ${learn ? 'bg-uva/40 text-white' : 'bg-uva/15 text-uva hover:bg-uva/25'}`}
          >
            📘 Entender el océano
          </button>
        </div>
        {layer && info && (
          <div className="mt-2 flex items-center gap-3">
            <img src={info.legend} alt={`Leyenda: ${info.title}`} className="h-9 max-w-[55%] rounded-md bg-[#fff]/90 object-contain px-1" />
            <p className="text-[11px] leading-tight text-slate-300">
              {date ? `Dato del ${new Date(`${date}T12:00:00Z`).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Último dato disponible'}
              <span className="block text-slate-500">{info.title}</span>
            </p>
          </div>
        )}
        {learn && (
          <div className="mt-2 flex flex-wrap gap-1.5 border-t border-white/10 pt-2 animate-fade-up">
            {oceanConcepts.map((c) => (
              <button
                key={c.id}
                onClick={() => {
                  play('open')
                  openPanel({ kind: 'concept', id: c.id })
                }}
                className="chip bg-white/5 text-slate-200 hover:bg-cyan-400/20"
              >
                {c.emoji} {c.wiki.replace(/\s*\(.*\)/, '')}
              </button>
            ))}
          </div>
        )}
      </div>
    </BottomDock>
  )
}
