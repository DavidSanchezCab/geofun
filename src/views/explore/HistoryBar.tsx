import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../../store'
import { BottomDock, useAsync } from '../../components/ui'
import { eventsAround, fmtHistYear, histLabelPoints, histYears, loadHistYear } from '../../lib/history'
import { EVENT_TYPES } from '../../lib/wikidata'
import { flyTo, pulseAt, setData } from '../../map/core'
import { play } from '../../lib/sound'

/** Barra inferior del lente Historia: elegir el año y ver qué venía pasando. */
export function HistoryBar() {
  const year = useStore((s) => s.histYear)
  const setYear = useStore((s) => s.setHistYear)
  const openPanel = useStore((s) => s.openPanel)
  const { data: years, error } = useAsync(() => histYears(), [])
  const [loadingMap, setLoadingMap] = useState(false)
  const [playing, setPlaying] = useState(false)

  const index = useMemo(() => {
    if (!years?.length) return 0
    let best = 0
    years.forEach((y, i) => Math.abs(y.year - year) < Math.abs(years[best].year - year) && (best = i))
    return best
  }, [years, year])
  const current = years?.[index]

  // Cargar el mapa del año elegido.
  useEffect(() => {
    if (!current) return
    let alive = true
    setLoadingMap(true)
    loadHistYear(current.file)
      .then((fc) => {
        if (!alive) return
        setData('hist', fc)
        setData('hist-labels', histLabelPoints(fc))
      })
      .catch(() => {
        if (!alive) return
        setData('hist', null)
        setData('hist-labels', null)
      })
      .finally(() => alive && setLoadingMap(false))
    return () => {
      alive = false
    }
  }, [current])

  // Al salir del lente se borra la capa histórica.
  useEffect(
    () => () => {
      setData('hist', null)
      setData('hist-labels', null)
    },
    [],
  )

  // Reproducir: avanza solo por los años disponibles.
  useEffect(() => {
    if (!playing || !years) return
    const t = setTimeout(() => {
      if (index >= years.length - 1) setPlaying(false)
      else {
        play('tick')
        setYear(years[index + 1].year)
      }
    }, 2600)
    return () => clearTimeout(t)
  }, [playing, index, years, setYear])

  const { data: events } = useAsync(() => (years && current ? eventsAround(current.year, years) : Promise.resolve([])), [current?.year, years])

  if (error) return null
  return (
    <BottomDock>
      <div className="glass rounded-3xl px-4 py-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              play('click')
              setPlaying((p) => !p)
            }}
            className="grid size-10 shrink-0 place-items-center rounded-full bg-coral text-lg text-sobre-acento shadow-lg hover:brightness-110"
            aria-label={playing ? 'Pausar' : 'Reproducir la historia'}
          >
            {playing ? '⏸' : '▶'}
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between">
              <span className="font-display text-2xl font-bold text-white">{current ? fmtHistYear(current.year) : '…'}</span>
              <span className="text-xs text-slate-400">{loadingMap ? 'Cargando fronteras…' : 'Mové la barra para viajar en el tiempo'}</span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(0, (years?.length ?? 1) - 1)}
              value={index}
              onChange={(e) => {
                play('tick')
                setPlaying(false)
                if (years) setYear(years[Number(e.target.value)].year)
              }}
              className="w-full accent-coral"
              aria-label="Año"
            />
          </div>
        </div>
        {events && events.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className="text-[11px] uppercase tracking-wide text-slate-400">Por esa época:</span>
            {events.map((e) => (
              <button
                key={e.qid}
                onClick={() => {
                  play('open')
                  if (e.coord) {
                    void flyTo(e.coord, 5)
                    void pulseAt(e.coord)
                  }
                  openPanel({ kind: 'feature', title: e.name, subtitle: e.typeLabel, wikiTitle: e.article ?? e.name, lngLat: e.coord ?? [0, 0] })
                }}
                className="chip bg-white/5 text-slate-200 hover:bg-coral/20"
              >
                {EVENT_TYPES[e.type]?.icon} {e.name}
              </button>
            ))}
          </div>
        )}
      </div>
    </BottomDock>
  )
}
