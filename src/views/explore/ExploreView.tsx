import { useCallback, useEffect, useState } from 'react'
import type { ExpressionSpecification } from 'maplibre-gl'
import { useStore, type Lens } from '../../store'
import { play } from '../../lib/sound'
import { countryAt, fitBoundsOf, loadCountries } from '../../lib/geo'
import { randomCuriosity } from '../../lib/curiosities'
import { flyTo, fitBounds, getMap, onMapClick, pulseAt, queryAt, queryBox, resetView, scaleInfo, selectCountry, setLabels, setHoverMode } from '../../map/core'
import { RELIEF_OCEAN, RELIEF_PHYSICAL } from '../../map/style'
import { fmtInt } from '../../lib/text'
import { InfoPanel } from './InfoPanel'
import { HistoryBar } from './HistoryBar'
import { OceanBar } from './OceanBar'
import { GeoBar, quakePanel } from './GeoBar'
import { PIN_EVENT } from './Timeline'

const LENSES: { id: Lens; label: string; icon: string; color: string; hint: string }[] = [
  { id: 'geografia', label: 'Geografía', icon: '🗺️', color: '#38bdf8', hint: 'Países, provincias y ciudades. Tocá un país.' },
  { id: 'fisico', label: 'Físico', icon: '⛰️', color: '#f59e0b', hint: 'Colores por altura, ríos, cordilleras y desiertos.' },
  { id: 'oceano', label: 'Océano', icon: '🌊', color: '#22d3ee', hint: 'Profundidad y datos de la NASA del mar.' },
  { id: 'geologia', label: 'Geología', icon: '🌋', color: '#fb7185', hint: 'Placas, volcanes y los sismos de los últimos días.' },
  { id: 'satelite', label: 'Satélite', icon: '🛰️', color: '#a3e635', hint: 'La Tierra como se ve desde arriba.' },
  { id: 'noche', label: 'Noche', icon: '🌃', color: '#fbbf24', hint: 'Luces de las ciudades y dónde es de día ahora.' },
  { id: 'historia', label: 'Historia', icon: '📜', color: '#fb7185', hint: 'Fronteras del pasado y líneas de tiempo.' },
]

export function ExploreView() {
  const lens = useStore((s) => s.lens)
  const setLens = useStore((s) => s.setLens)
  const panel = useStore((s) => s.panel)
  const openPanel = useStore((s) => s.openPanel)
  const showToast = useStore((s) => s.showToast)
  const [hint, setHint] = useState<string | null>(null)

  // Al entrar a Explorar: nombres visibles y resaltado normal.
  useEffect(() => {
    setLabels(true)
    setHoverMode(null)
  }, [])

  // Qué pasa al tocar el mapa depende del lente.
  useEffect(
    () =>
      onMapClick(async (e) => {
        const st = useStore.getState()
        const lngLat: [number, number] = [e.lngLat.lng, e.lngLat.lat]
        const pin = queryBox(e.point, ['pins'], 8)[0]
        if (pin?.properties?.pid) {
          play('tick')
          window.dispatchEvent(new CustomEvent(PIN_EVENT, { detail: String(pin.properties.pid) }))
          return
        }
        const idx = await loadCountries()
        const modern = countryAt(idx, lngLat[0], lngLat[1])
        play('open')

        if (st.lens === 'historia') {
          const h = queryAt(e.point, ['hist-fill'])[0]
          if (h) {
            const p = h.properties as Record<string, string>
            st.openPanel({ kind: 'historic', name: p.NAME, nameEs: p.nameEs, partOf: p.PARTOF, year: st.histYear, lngLat, modernId: modern?.properties.id })
          } else if (modern) st.openPanel({ kind: 'country', id: modern.properties.id, tab: 'historia' })
          return
        }

        if (st.lens === 'geologia') {
          const hit = queryBox(e.point, ['quakes', 'volcanoes'], 8)[0] ?? queryBox(e.point, ['plates'], 6)[0]
          const p = (hit?.properties ?? {}) as Record<string, string | number | boolean | undefined>
          const coord: [number, number] = hit?.geometry.type === 'Point' ? (hit.geometry.coordinates as [number, number]) : lngLat
          void pulseAt(coord)
          if (hit?.layer.id === 'quakes') {
            st.openPanel(quakePanel({ mag: Number(p.mag), time: Number(p.time), depth: Number(p.depth), tsunami: !!p.tsunami, url: p.url as string | undefined }, coord))
            return
          }
          if (hit?.layer.id === 'volcanoes') {
            st.openPanel({
              kind: 'feature',
              title: String(p.name),
              subtitle: String(p.type),
              qid: p.qid as string,
              wikiTitle: (p.article as string | undefined) ?? String(p.name),
              concept: 'volcan',
              lngLat: coord,
              depth: true,
            })
            return
          }
          if (hit?.layer.id === 'plates') {
            st.openPanel({ kind: 'concept', id: p.subduction ? 'subduccion' : 'placa' })
            return
          }
          st.openPanel({
            kind: 'feature',
            title: modern ? `Un punto de ${modern.properties.name}` : 'Un punto del océano',
            lngLat,
            depth: true,
          })
          return
        }

        if (st.lens === 'oceano' || st.lens === 'fisico') {
          const point = queryBox(e.point, ['ocean-features', 'peaks', 'capes'], 10)[0]
          const area = point ?? queryAt(e.point, ['regions-hit', 'marine-hit'])[0]
          if (area) {
            const p = area.properties as Record<string, string | number | undefined>
            const title = String(p.name ?? p.name_es ?? p.NAME_ES ?? p.NAME ?? '')
            const qid = (p.qid ?? p.wikidataid ?? p.WIKIDATAID) as string | undefined
            const coord: [number, number] = area.geometry.type === 'Point' ? (area.geometry.coordinates as [number, number]) : lngLat
            void pulseAt(coord)
            st.openPanel({ kind: 'feature', title, qid, wikiTitle: (p.article as string) ?? title, concept: p.concept as string | undefined, lngLat: coord, depth: true })
            return
          }
          void pulseAt(lngLat)
          st.openPanel({
            kind: 'feature',
            title: modern ? `Un punto de ${modern.properties.name}` : 'Un punto del océano',
            subtitle: modern ? undefined : 'Mar abierto',
            lngLat,
            depth: true,
          })
          return
        }

        const district = queryAt(e.point, ['admin2-hit'])[0]
        if (district) {
          const name = String(district.properties.name)
          const prov = queryAt(e.point, ['admin1-fill'])[0]?.properties.name as string | undefined
          void pulseAt(lngLat)
          st.openPanel({ kind: 'feature', title: name, subtitle: prov, wikiSearch: `${name} ${prov ?? ''}`.trim(), lngLat, depth: true })
          return
        }
        const province = queryAt(e.point, ['admin1-fill'])[0]
        if (province && st.panel?.kind === 'country') {
          st.openPanel({ ...st.panel, tab: 'provincias', provinceKey: String(province.properties.key) })
          return
        }
        if (modern) {
          void selectCountry(modern.properties.id)
          void pulseAt(null)
          st.openPanel({ kind: 'country', id: modern.properties.id })
          const b = idx.bounds.get(modern.properties.id)
          if (b && getMap()!.getZoom() < 4) void fitBounds(fitBoundsOf(b), { sound: false })
          return
        }
        const sea = queryAt(e.point, ['marine-hit'])[0]
        if (sea) {
          const p = sea.properties as Record<string, string>
          void pulseAt(lngLat)
          st.openPanel({ kind: 'feature', title: p.name_es ?? p.name, qid: p.wikidataid, wikiTitle: p.name_es ?? p.name, lngLat, depth: true })
        }
      }),
    [],
  )

  const changeLens = useCallback(
    (l: Lens) => {
      play('click')
      setLens(l)
      const def = LENSES.find((x) => x.id === l)
      setHint(def?.hint ?? null)
      if (panel?.kind === 'historic' && l !== 'historia') openPanel(null)
    },
    [setLens, panel, openPanel],
  )

  useEffect(() => {
    if (!hint) return
    const t = setTimeout(() => setHint(null), 4200)
    return () => clearTimeout(t)
  }, [hint])

  const surprise = async () => {
    play('click')
    showToast('Buscando algo para contarte…')
    const c = await randomCuriosity()
    if (!c) {
      showToast('No pude conseguir una curiosidad ahora. ¿Probás de nuevo?', 'bad')
      return
    }
    openPanel({ kind: 'curiosity', curiosity: c })
    if (c.coord) {
      void flyTo(c.coord, c.zoom ?? 5)
      void pulseAt(c.coord)
    }
  }

  return (
    <>
      {/* Lentes */}
      <div className="pointer-events-auto fixed left-3 top-1/2 z-20 -translate-y-1/2 md:left-5">
        <div className="glass flex flex-col gap-1 rounded-3xl p-1.5">
          {LENSES.map((l) => (
            <button
              key={l.id}
              onClick={() => changeLens(l.id)}
              title={l.hint}
              aria-pressed={lens === l.id}
              className={`group flex items-center gap-2 rounded-2xl px-2 py-2 text-left transition md:pr-4 ${
                lens === l.id ? 'bg-white/15 text-white' : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <span
                className={`grid size-9 place-items-center rounded-xl text-lg transition ${lens === l.id ? 'scale-110 shadow-lg' : 'group-hover:scale-105'}`}
                style={{ background: lens === l.id ? l.color : `${l.color}33` }}
              >
                {l.icon}
              </span>
              <span className="hidden text-sm font-semibold md:inline">{l.label}</span>
            </button>
          ))}
        </div>
      </div>

      {hint && (
        <div className="pointer-events-none fixed left-1/2 top-20 z-20 -translate-x-1/2 animate-fade-up">
          <div className="glass rounded-full px-4 py-1.5 text-sm text-slate-200">{hint}</div>
        </div>
      )}

      <MapControls onSurprise={surprise} />
      <ScaleBadge />
      {(lens === 'fisico' || lens === 'oceano') && <ReliefLegend lens={lens} />}
      {lens === 'historia' && <HistoryBar />}
      {lens === 'oceano' && <OceanBar />}
      {lens === 'geologia' && <GeoBar />}
      <InfoPanel />
    </>
  )
}

function ControlButton({ onClick, label, icon, active }: { onClick: () => void; label: string; icon: string; active?: boolean }) {
  return (
    <button
      onClick={() => {
        play('click')
        onClick()
      }}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`flex items-center gap-2 rounded-2xl px-3 py-2 text-sm font-semibold transition ${active ? 'bg-white/15 text-white' : 'text-slate-300 hover:bg-white/10'}`}
    >
      <span aria-hidden className="text-base">{icon}</span>
      <span className="hidden lg:inline">{label}</span>
    </button>
  )
}

function MapControls({ onSurprise }: { onSurprise: () => void }) {
  const globe = useStore((s) => s.globe)
  const setGlobe = useStore((s) => s.setGlobe)
  const lens = useStore((s) => s.lens)
  const terrain3d = useStore((s) => s.terrain3d)
  const setTerrain3d = useStore((s) => s.setTerrain3d)
  return (
    <div className="pointer-events-auto fixed bottom-4 left-3 z-20 md:left-5">
      <div className="glass flex items-center gap-1 rounded-2xl p-1">
        <ControlButton onClick={() => setGlobe(!globe)} label={globe ? 'Globo' : 'Plano'} icon={globe ? '🌍' : '🗺️'} active />
        {(lens === 'fisico' || lens === 'satelite') && <ControlButton onClick={() => setTerrain3d(!terrain3d)} label="Relieve 3D" icon="🏔️" active={terrain3d} />}
        <ControlButton onClick={() => void resetView()} label="Ver todo" icon="🔭" />
        <button
          onClick={onSurprise}
          className="ml-1 flex items-center gap-2 rounded-2xl bg-linear-to-r from-sol to-coral px-3 py-2 text-sm font-bold text-sobre-acento shadow-lg shadow-coral/20 transition hover:brightness-110 active:scale-95"
        >
          <span aria-hidden>🎲</span>
          <span className="hidden sm:inline">¿Sabías que…?</span>
        </button>
      </div>
    </div>
  )
}

function ScaleBadge() {
  const [info, setInfo] = useState(scaleInfo())
  useEffect(() => {
    const m = getMap()
    if (!m) return
    const update = () => setInfo(scaleInfo())
    update()
    m.on('move', update)
    return () => {
      m.off('move', update)
    }
  }, [])
  if (!info) return null
  const km = info.kmPerCm
  const kmText = km >= 10 ? fmtInt(Math.round(km)) : km >= 1 ? km.toFixed(1).replace('.', ',') : `${fmtInt(Math.round(km * 1000))} m`
  const ratio = info.ratio >= 1e6 ? `${fmtInt(Math.round(info.ratio / 1e5) * 1e5)}` : fmtInt(Math.round(info.ratio / 100) * 100)
  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-10 hidden -translate-x-1/2 md:block">
      <div className="glass flex items-center gap-3 rounded-full px-4 py-1.5 text-xs text-slate-200" title="Escala aproximada en el centro de la pantalla">
        <span className="inline-block h-1.5 w-[37.8px] rounded-full bg-linear-to-r from-mar to-uva" aria-hidden />
        <span>
          1 cm ≈ <b>{km >= 1 ? `${kmText} km` : kmText}</b>
        </span>
        <span className="text-slate-400">escala ≈ 1:{ratio}</span>
      </div>
    </div>
  )
}

/** Leyenda armada con la misma rampa de colores que usa el mapa. */
function ReliefLegend({ lens }: { lens: 'fisico' | 'oceano' }) {
  const expr = (lens === 'oceano' ? RELIEF_OCEAN : RELIEF_PHYSICAL) as ExpressionSpecification
  const stops: [number, string][] = []
  for (let i = 3; i < expr.length; i += 2) stops.push([expr[i] as number, expr[i + 1] as string])
  const min = stops[0][0]
  const max = stops[stops.length - 1][0]
  const gradient = `linear-gradient(90deg, ${stops.map(([v, c]) => `${c} ${(((v - min) / (max - min)) * 100).toFixed(1)}%`).join(', ')})`
  return (
    <div className="pointer-events-none fixed bottom-20 left-5 z-10 hidden md:block">
      <div className="glass w-64 rounded-2xl px-3 py-2">
        <div className="mb-1 flex justify-between text-[11px] text-slate-300">
          <span>{lens === 'oceano' ? 'Profundidad' : 'Altura'}</span>
          <span>metros</span>
        </div>
        <div className="h-2.5 rounded-full" style={{ background: gradient }} />
        <div className="relative mt-1 h-3 text-[10px] text-slate-400">
          <span className="absolute left-0">{fmtInt(min)}</span>
          <span className="absolute -translate-x-1/2" style={{ left: `${((0 - min) / (max - min)) * 100}%` }}>
            0
          </span>
          <span className="absolute right-0">{fmtInt(max)}</span>
        </div>
      </div>
    </div>
  )
}
