import { useState } from 'react'
import { useStore, type Panel } from '../../store'
import { BottomDock, useAsync } from '../../components/ui'
import { DEPTH_COLORS, QUAKE_FEEDS } from '../../data/geology'
import { CONCEPTS } from '../../data/landforms'
import { quakes, timeAgo, type Quake } from '../../lib/geology'
import { flyTo, pulseAt } from '../../map/core'
import { fmtInt } from '../../lib/text'
import { play } from '../../lib/sound'

const fmtMag = (m: number) => m.toLocaleString('es-AR', { minimumFractionDigits: 1 })

/** Panel de un sismo, al tocarlo en el mapa o desde «el más fuerte». */
export function quakePanel(p: Pick<Quake, 'mag' | 'time' | 'depth' | 'tsunami' | 'url'>, coord: [number, number]): Panel {
  return {
    kind: 'feature',
    title: `Sismo de magnitud ${fmtMag(p.mag)}`,
    subtitle: `${timeAgo(p.time)} · ${new Date(p.time).toLocaleString('es-AR', { dateStyle: 'medium', timeStyle: 'short' })}`,
    concept: 'terremoto',
    lngLat: coord,
    facts: [
      { label: 'Magnitud', icon: '📏', value: fmtMag(p.mag) },
      { label: 'Profundidad del foco', icon: '⬇️', value: `${fmtInt(p.depth)} km` },
      ...(p.tsunami ? [{ label: 'Tsunami', icon: '🌊', value: 'Hubo aviso' }] : []),
    ],
    link: p.url ? { href: p.url, label: 'Ficha del sismo en el USGS' } : undefined,
  }
}

/** Sismos reales del USGS (último día, semana o mes), qué significa cada color y conceptos para entenderlo. */
export function GeoBar() {
  const feed = useStore((s) => s.quakeFeed)
  const setFeed = useStore((s) => s.setQuakeFeed)
  const openPanel = useStore((s) => s.openPanel)
  const { data, error } = useAsync(() => quakes(feed), [feed])
  const [learn, setLearn] = useState(false)
  // En el celular la leyenda se pliega: con ella abierta la barra ocupaba cinco renglones.
  const [legend, setLegend] = useState(false)
  const strongest = data?.features[0]
  const concepts = CONCEPTS.filter((c) => c.group === 'geologia')

  const goToStrongest = () => {
    if (!strongest) return
    play('open')
    const coord = strongest.geometry.coordinates as [number, number]
    void flyTo(coord, 5)
    void pulseAt(coord)
    openPanel(quakePanel(strongest.properties, coord))
  }

  return (
    <BottomDock>
      <div className="glass rounded-3xl px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-bold uppercase tracking-wide text-coral">Sismos</span>
          {QUAKE_FEEDS.map((f) => (
            <button
              key={f.id}
              onClick={() => {
                play('click')
                setFeed(f.id)
              }}
              aria-pressed={feed === f.id}
              className={`chip px-2.5 py-1 text-xs ${feed === f.id ? 'bg-coral text-sobre-acento' : 'bg-white/5 text-slate-200 hover:bg-white/10'}`}
            >
              {f.label}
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
            📘 Entender la Tierra
          </button>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] leading-tight text-slate-300">
          {error && <span>No se pudieron bajar los sismos del USGS. Se ven las placas y los volcanes.</span>}
          {data && (
            <span>
              {fmtInt(data.features.length)} sismos de magnitud {feed === 'mes' ? '4,5' : '2,5'} o más
              {strongest && (
                <>
                  {' · '}
                  <button onClick={goToStrongest} className="font-semibold text-coral underline-offset-2 hover:underline">
                    el más fuerte: {fmtMag(strongest.properties.mag)}, {timeAgo(strongest.properties.time)}
                  </button>
                </>
              )}
            </span>
          )}
          <button
            onClick={() => {
              play('click')
              setLegend((x) => !x)
            }}
            aria-expanded={legend}
            className="font-semibold text-slate-200 underline-offset-2 hover:underline sm:hidden"
          >
            {legend ? 'Ocultar colores' : '¿Qué es cada color?'}
          </button>
          <div className={`${legend ? 'flex' : 'hidden'} flex-wrap items-center gap-x-4 gap-y-1 sm:flex`}>
            <span className="flex items-center gap-1.5" aria-label="Color según la profundidad del foco">
              Profundidad:
              {DEPTH_COLORS.map(([km, color], i) => (
                <span key={km} className="flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: color }} aria-hidden />
                  {i === DEPTH_COLORS.length - 1 ? `${km} km` : km}
                </span>
              ))}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 rounded" style={{ background: '#fb7185' }} aria-hidden /> una placa se hunde bajo otra
              <span className="ml-2 inline-block h-0.5 w-4 rounded" style={{ background: '#fdba74' }} aria-hidden /> otros límites
              <span className="ml-2 text-sol" aria-hidden>▲</span> volcán
            </span>
          </div>
        </div>

        {learn && (
          <div className="mt-2 flex flex-wrap gap-1.5 border-t border-white/10 pt-2 animate-fade-up">
            {concepts.map((c) => (
              <button
                key={c.id}
                onClick={() => {
                  play('open')
                  openPanel({ kind: 'concept', id: c.id })
                }}
                className="chip bg-white/5 text-slate-200 hover:bg-coral/20"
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
