import { useEffect, useMemo, useRef, useState } from 'react'
import { geoArea, geoCentroid, geoCircle, geoGraticule10, geoMercatorRaw, geoPath, geoProjection, geoRotation, type GeoProjection } from 'd3-geo'
import type { Feature, FeatureCollection, MultiPolygon, Polygon, Position } from 'geojson'
import { PRESERVES, PROJECTIONS, PROJECTION_BY_ID, type ProjectionDef } from '../../data/projections'
import { projectionMeta, type ProjectionMeta } from '../../lib/projections'
import { cachedJson, DAY } from '../../lib/cache'
import { homeCountry, loadCountries, NE, type CountryFeature } from '../../lib/geo'
import { fmtArea, fmtInt, fmtWikidataDate, normalize } from '../../lib/text'
import { Spinner, Tabs, useAsync, WikiCard } from '../../components/ui'
import { play } from '../../lib/sound'
import { accentText } from '../../lib/theme'

type Tab = 'proyecciones' | 'tamano' | 'escala'

const loadLand = () => cachedJson<FeatureCollection>(`${NE}/ne_110m_land.geojson`, { ttl: 60 * DAY })

export default function ProjectionsView() {
  const [tab, setTab] = useState<Tab>('proyecciones')
  return (
    <div className="fixed inset-0 z-10 overflow-y-auto fondo-seccion px-4 pb-10 pt-24 md:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-4xl font-bold text-white md:text-5xl">
              Aplanar una <span className="text-gradient">naranja</span>
            </h1>
            <p className="mt-1 max-w-2xl text-slate-300">Ningún mapa plano puede mostrar la Tierra sin deformarla. Cada proyección elige qué sacrificar.</p>
          </div>
          <div className="w-full max-w-md">
            <Tabs
              tabs={[
                { id: 'proyecciones', label: '🗺️ Proyecciones' },
                { id: 'tamano', label: '🐘 Tamaño real' },
                { id: 'escala', label: '📏 Escala' },
              ]}
              value={tab}
              onChange={setTab}
            />
          </div>
        </div>
        <div className="mt-6">
          {tab === 'proyecciones' && <ProjectionExplorer />}
          {tab === 'tamano' && <TrueSize />}
          {tab === 'escala' && <ScaleExplorer />}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Explorador de proyecciones

function useCanvasSize(ref: React.RefObject<HTMLDivElement | null>, ratio = 0.55) {
  const [size, setSize] = useState({ w: 800, h: 440 })
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width)
      setSize({ w, h: Math.round(Math.min(window.innerHeight * 0.62, w * ratio)) })
    })
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [ref, ratio])
  return size
}

// El dibujo usa píxeles lógicos, aunque el canvas se muestre a otra escala.
function canvasPoint(e: React.PointerEvent<HTMLCanvasElement>, w: number, h: number): [number, number] {
  const r = e.currentTarget.getBoundingClientRect()
  return [((e.clientX - r.left) * w) / r.width, ((e.clientY - r.top) * h) / r.height]
}

function makeProjection(def: ProjectionDef, from: ProjectionDef | null, t: number): GeoProjection {
  if (from && t < 1 && from.raw && def.raw) {
    const a = from.raw
    const b = def.raw
    return geoProjection((l, p) => {
      const [x0, y0] = a(l, p)
      const [x1, y1] = b(l, p)
      return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]
    })
  }
  return def.make()
}

const SPHERE = { type: 'Sphere' } as const

function ProjectionExplorer() {
  const [id, setId] = useState('mercator')
  const [prev, setPrev] = useState<string | null>(null)
  const [t, setT] = useState(1)
  const [rotate, setRotate] = useState<[number, number]>([0, 0])
  const [tissot, setTissot] = useState(true)
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const { w, h } = useCanvasSize(wrap)
  const { data: land } = useAsync(loadLand, [])
  const { data: meta } = useAsync(() => projectionMeta(PROJECTIONS.map((p) => p.qid)), [])
  const def = PROJECTION_BY_ID.get(id)!

  const select = (next: string) => {
    if (next === id) return
    play('whoosh')
    setPrev(id)
    setId(next)
    setT(0)
    const nextDef = PROJECTION_BY_ID.get(next)!
    if (!nextDef.globe) setRotate(([l]) => [l, 0])
  }

  // Animación de una proyección a otra.
  useEffect(() => {
    if (t >= 1) return
    const start = performance.now()
    let raf = 0
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / 900)
      setT(k < 1 ? 1 - Math.pow(1 - k, 3) : 1)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // Dibujo.
  useEffect(() => {
    const c = canvas.current
    if (!c || !land) return
    const dpr = window.devicePixelRatio || 1
    c.width = w * dpr
    c.height = h * dpr
    const ctx = c.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const fromDef = prev ? PROJECTION_BY_ID.get(prev)! : null
    const proj = makeProjection(def, fromDef, t)
    proj.rotate([rotate[0], def.globe ? rotate[1] : 0])
    const outline = def.maxLat
      ? { type: 'Polygon' as const, coordinates: [[[-180, -def.maxLat], [180, -def.maxLat], [180, def.maxLat], [-180, def.maxLat], [-180, -def.maxLat]]] }
      : SPHERE
    if (def.globe && 'clipAngle' in proj && id === 'gnomonic') proj.clipAngle(60)
    proj.fitExtent([[12, 12], [w - 12, h - 12]], outline as never)
    if (def.maxLat) proj.clipExtent([[0, 0], [w, h]])
    const path = geoPath(proj, ctx)

    ctx.beginPath()
    path(SPHERE)
    const grad = ctx.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0, '#1e3a8a')
    grad.addColorStop(1, '#0c4a6e')
    ctx.fillStyle = grad
    ctx.fill()

    ctx.beginPath()
    path(geoGraticule10())
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'
    ctx.lineWidth = 0.7
    ctx.stroke()

    ctx.beginPath()
    path(land)
    ctx.fillStyle = '#b7dc8f'
    ctx.fill()
    ctx.strokeStyle = 'rgba(20,40,20,0.35)'
    ctx.lineWidth = 0.6
    ctx.stroke()

    if (tissot) {
      ctx.beginPath()
      for (let lat = -75; lat <= 75; lat += 25) {
        for (let lon = -165; lon <= 165; lon += 30) path(geoCircle().center([lon, lat]).radius(4.5)())
      }
      ctx.fillStyle = 'rgba(251,113,133,0.55)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'
      ctx.lineWidth = 0.8
      ctx.stroke()
    }

    ctx.beginPath()
    path(SPHERE)
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'
    ctx.lineWidth = 1.2
    ctx.stroke()
  }, [land, w, h, def, prev, t, rotate, tissot, id])

  // Arrastrar para girar.
  const drag = useRef<{ x: number; y: number; r: [number, number] } | null>(null)
  const m = meta?.get(def.qid)
  const fam = PRESERVES[def.preserves]

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[230px_minmax(0,1fr)]">
      <div className="glass max-h-[70vh] overflow-y-auto rounded-3xl p-2">
        {!meta && <Spinner label="Leyendo Wikidata…" />}
        {(Object.keys(PRESERVES) as (keyof typeof PRESERVES)[]).map((k) => {
          const items = PROJECTIONS.filter((p) => p.preserves === k)
          if (!items.length) return null
          return (
            <div key={k} className="mb-2">
              <p className="px-2 pt-2 text-[11px] font-bold uppercase tracking-widest" style={{ color: accentText(PRESERVES[k].color) }}>
                {PRESERVES[k].label}
              </p>
              {items.map((p) => (
                <button
                  key={p.id}
                  onClick={() => select(p.id)}
                  className={`block w-full rounded-xl px-2 py-1.5 text-left text-sm transition ${p.id === id ? 'bg-white/15 font-semibold text-white' : 'text-slate-300 hover:bg-white/5'}`}
                >
                  {meta?.get(p.qid)?.label ?? '…'}
                </button>
              ))}
            </div>
          )
        })}
      </div>
      <div className="min-w-0 space-y-4">
        <div ref={wrap} className="glass min-w-0 relative overflow-hidden rounded-3xl p-2">
          <canvas
            ref={canvas}
            style={{ aspectRatio: `${w} / ${h}` }}
            className="block h-auto w-full cursor-grab touch-none active:cursor-grabbing"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              const [x, y] = canvasPoint(e, w, h)
              drag.current = { x, y, r: rotate }
            }}
            onPointerMove={(e) => {
              if (!drag.current) return
              const [x, y] = canvasPoint(e, w, h)
              const dx = x - drag.current.x
              const dy = y - drag.current.y
              setRotate([drag.current.r[0] + dx * 0.4, Math.max(-90, Math.min(90, drag.current.r[1] - dy * 0.4))])
            }}
            onPointerUp={() => (drag.current = null)}
            aria-label={`Mapa del mundo en proyección ${m?.label ?? id}. Arrastrá para girarlo.`}
          />
          <div className="absolute bottom-3 right-3 flex gap-2">
            <button className={`chip px-3 py-1 ${tissot ? 'bg-coral/80 text-white' : 'bg-ink-950/70 text-slate-300'}`} onClick={() => setTissot((x) => !x)}>
              ⭕ Círculos de Tissot
            </button>
            <button className="chip bg-ink-950/70 px-3 py-1 text-slate-300" onClick={() => setRotate([0, 0])}>
              ↺ Centrar
            </button>
          </div>
        </div>
        <ProjectionInfo meta={m} famLabel={fam.label} famColor={fam.color} famQid={fam.qid} />
      </div>
    </div>
  )
}

function ProjectionInfo({ meta, famLabel, famColor, famQid }: { meta?: ProjectionMeta; famLabel: string; famColor: string; famQid: string }) {
  const { data: famMeta } = useAsync(() => projectionMeta([famQid], { parentArticle: true }), [famQid])
  const fam = famMeta?.get(famQid)
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_280px]">
      <div className="glass min-w-0 wrap-anywhere rounded-3xl p-5">
        {meta ? (
          <>
            <h2 className="font-display text-3xl font-bold text-white">{meta.label}</h2>
            <p className="mt-1 text-sm text-slate-400">
              {meta.inventors.length > 0 && <>Creada por {meta.inventors.join(', ')}</>}
              {meta.date && <> · {fmtWikidataDate(meta.date)}</>}
            </p>
            <div className="mt-3">{meta.wiki ? <WikiCard key={meta.wiki.title} title={meta.wiki.title} lang={meta.wiki.lang} compact showImage={false} /> : null}</div>
          </>
        ) : (
          <Spinner />
        )}
      </div>
      <div className="glass min-w-0 wrap-anywhere rounded-3xl p-5">
        <p className="text-xs font-bold uppercase tracking-widest" style={{ color: accentText(famColor) }}>
          Familia: {famLabel}
        </p>
        {fam?.wiki && <WikiCard key={fam.wiki.title} title={fam.wiki.title} lang={fam.wiki.lang} compact showImage={false} />}
        <p className="mt-3 text-xs text-slate-400">
          Los círculos rojos son todos del mismo tamaño sobre el globo. Si en el mapa cambian de tamaño, la proyección deforma las áreas; si se estiran, deforma
          las formas.
        </p>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Tamaño real: mover países sobre un Mercator

const COLORS = ['#fb7185', '#fbbf24', '#34d399', '#a78bfa', '#38bdf8', '#f472b6']

interface Placed {
  f: CountryFeature
  center: [number, number]
  color: string
}

/** Mueve un país en la esfera para que su centro quede en `to` (conserva tamaño y forma reales). */
function moveFeature(f: CountryFeature, to: [number, number]): Feature<Polygon | MultiPolygon> {
  const from = geoCentroid(f) as [number, number]
  const toOrigin = geoRotation([-from[0], -from[1]])
  const toTarget = geoRotation([-to[0], -to[1]]).invert
  const mv = (pt: Position) => toTarget(toOrigin(pt as [number, number])) as Position
  const g = f.geometry
  const geometry: Polygon | MultiPolygon =
    g.type === 'Polygon'
      ? { type: 'Polygon', coordinates: g.coordinates.map((ring) => ring.map(mv)) }
      : { type: 'MultiPolygon', coordinates: g.coordinates.map((poly) => poly.map((ring) => ring.map(mv))) }
  return { type: 'Feature', properties: {}, geometry }
}

function clampedMercator(l: number, ph: number) {
  const lim = (84 * Math.PI) / 180
  return geoMercatorRaw(l, Math.max(-lim, Math.min(lim, ph)))
}
// D3 necesita la inversa para pasar del punto que se toca a las coordenadas del mapa.
clampedMercator.invert = geoMercatorRaw.invert

function TrueSize() {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const { w, h } = useCanvasSize(wrap, 0.57)
  const { data: land } = useAsync(loadLand, [])
  const { data: idx } = useAsync(() => loadCountries(), [])
  const [placed, setPlaced] = useState<Placed[]>([])
  const [q, setQ] = useState('')
  const dragging = useRef<number | null>(null)

  const projection = useMemo(() => {
    const p = geoProjection(clampedMercator)
    p.fitExtent([[0, 0], [w, h]], { type: 'MultiPoint', coordinates: [[-180, -60], [180, 78]] } as never)
    return p
  }, [w, h])

  // Para empezar: tu país, si el navegador lo dice.
  useEffect(() => {
    void homeCountry().then((f) => {
      if (f) setPlaced([{ f, center: geoCentroid(f) as [number, number], color: COLORS[0] }])
    })
  }, [])

  useEffect(() => {
    const c = canvas.current
    if (!c || !land) return
    const dpr = window.devicePixelRatio || 1
    c.width = w * dpr
    c.height = h * dpr
    const ctx = c.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = '#123a63'
    ctx.fillRect(0, 0, w, h)
    const path = geoPath(projection, ctx)
    ctx.beginPath()
    path(geoGraticule10())
    ctx.strokeStyle = 'rgba(255,255,255,0.1)'
    ctx.stroke()
    ctx.beginPath()
    path(land)
    ctx.fillStyle = '#d6cfb8'
    ctx.fill()
    for (const p of placed) {
      ctx.beginPath()
      path(moveFeature(p.f, p.center))
      ctx.fillStyle = `${p.color}cc`
      ctx.fill()
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 1.5
      ctx.stroke()
      const [x, y] = projection(p.center) ?? [0, 0]
      ctx.font = 'bold 13px Inter, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillStyle = '#0b1220'
      ctx.fillText(p.f.properties.name, x, y + 4)
    }
  }, [land, placed, projection, w, h])

  const matches = useMemo(() => {
    if (!idx || q.trim().length < 2) return []
    const n = normalize(q)
    return idx.fc.features.filter((f) => normalize(f.properties.name).includes(n)).slice(0, 6)
  }, [idx, q])

  const add = (f: CountryFeature) => {
    play('drop')
    setPlaced((prev) => [...prev.slice(-5), { f, center: geoCentroid(f) as [number, number], color: COLORS[prev.length % COLORS.length] }])
    setQ('')
  }

  const pick = (x: number, y: number) => {
    const ll = projection.invert?.([x, y])
    if (!ll) return null
    for (let i = placed.length - 1; i >= 0; i--) {
      const moved = moveFeature(placed[i].f, placed[i].center)
      const ctx = document.createElement('canvas').getContext('2d')!
      const path = geoPath(projection, ctx)
      ctx.beginPath()
      path(moved)
      if (ctx.isPointInPath(x, y)) return i
    }
    return null
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div ref={wrap} className="glass min-w-0 overflow-hidden rounded-3xl p-2">
        <canvas
          ref={canvas}
          style={{ aspectRatio: `${w} / ${h}` }}
          className="block h-auto w-full cursor-grab touch-none active:cursor-grabbing"
          onPointerDown={(e) => {
            const i = pick(...canvasPoint(e, w, h))
            if (i === null) return
            e.currentTarget.setPointerCapture(e.pointerId)
            dragging.current = i
            play('tick')
          }}
          onPointerMove={(e) => {
            if (dragging.current === null) return
            const ll = projection.invert?.(canvasPoint(e, w, h))
            if (!ll) return
            const i = dragging.current
            setPlaced((prev) => prev.map((p, k) => (k === i ? { ...p, center: [ll[0], Math.max(-75, Math.min(80, ll[1]))] } : p)))
          }}
          onPointerUp={() => {
            if (dragging.current !== null) play('drop')
            dragging.current = null
          }}
          aria-label="Mapa de Mercator: arrastrá los países para comparar su tamaño real"
        />
      </div>
      <div className="min-w-0 space-y-4">
        <div className="glass rounded-3xl p-5">
          <h2 className="font-display text-2xl font-bold text-white">¿Qué tan grande es en realidad?</h2>
          <p className="mt-1 text-sm text-slate-300">
            Este mapa usa Mercator, como casi todos los mapas web. Agregá países y arrastralos: hacia los polos se ven enormes, pero su tamaño real no cambia.
          </p>
          <input className="input mt-3" placeholder="Agregá un país (ej. Groenlandia)" value={q} onChange={(e) => setQ(e.target.value)} />
          {matches.length > 0 && (
            <ul className="mt-2 space-y-1">
              {matches.map((f) => (
                <li key={f.properties.id}>
                  <button className="w-full rounded-xl px-3 py-1.5 text-left text-sm text-slate-200 hover:bg-white/10" onClick={() => add(f)}>
                    + {f.properties.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="glass rounded-3xl p-5">
          <p className="mb-2 text-xs uppercase tracking-wide text-slate-400">Superficie calculada con la geometría</p>
          {placed.length === 0 && <p className="text-sm text-slate-400">Agregá un país para empezar.</p>}
          <ul className="space-y-1.5">
            {placed
              .map((p) => ({ p, km2: geoArea(p.f) * 6371 * 6371 }))
              .sort((a, b) => b.km2 - a.km2)
              .map(({ p, km2 }, _, arr) => (
                <li key={p.f.properties.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2">
                    <span className="size-3 rounded-full" style={{ background: p.color }} />
                    <span className="font-semibold text-white">{p.f.properties.name}</span>
                  </span>
                  <span className="text-right text-slate-300">
                    {fmtArea(km2)}
                    {arr[0].p !== p && <span className="block text-[11px] text-slate-500">entra {fmtInt(arr[0].km2 / km2)} veces en {arr[0].p.f.properties.name}</span>}
                  </span>
                </li>
              ))}
          </ul>
          {placed.length > 0 && (
            <button className="mt-3 text-xs font-semibold text-coral hover:underline" onClick={() => setPlaced([])}>
              Limpiar
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Escala

const SCALES = [1_000_000, 2_500_000, 5_000_000, 10_000_000, 25_000_000, 50_000_000, 100_000_000]

function ScaleExplorer() {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const { w, h } = useCanvasSize(wrap, 0.5)
  const [k, setK] = useState(4)
  const { data: land } = useAsync(loadLand, [])
  const { data: home } = useAsync(() => homeCountry(), [])
  const scale = SCALES[k]
  const pxPerCm = 96 / 2.54
  const kmPerCm = scale / 100_000

  useEffect(() => {
    const c = canvas.current
    if (!c || !land) return
    const dpr = window.devicePixelRatio || 1
    c.width = w * dpr
    c.height = h * dpr
    const ctx = c.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = '#123a63'
    ctx.fillRect(0, 0, w, h)
    const center = home ? (geoCentroid(home) as [number, number]) : [0, 0]
    // Proyección ortográfica centrada en tu país, con la escala elegida (radio terrestre en px).
    const earthRadiusCm = 637_100_000 / scale
    const proj = geoProjection((x, y) => [Math.cos(y) * Math.sin(x), Math.sin(y)])
      .rotate([-center[0], -center[1]])
      .scale(earthRadiusCm * pxPerCm)
      .translate([w / 2, h / 2])
      .clipAngle(90)
    const path = geoPath(proj, ctx)
    ctx.beginPath()
    path(land)
    ctx.fillStyle = '#b7dc8f'
    ctx.fill()
    if (home) {
      ctx.beginPath()
      path(home)
      ctx.strokeStyle = '#fbbf24'
      ctx.lineWidth = 2
      ctx.stroke()
    }
  }, [land, home, w, h, scale, pxPerCm])

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div ref={wrap} className="glass min-w-0 relative overflow-hidden rounded-3xl p-2">
        <canvas ref={canvas} className="block h-auto w-full" style={{ aspectRatio: `${w} / ${h}` }} aria-label="Mapa a la escala elegida" />
        <div className="absolute bottom-4 left-4 rounded-xl bg-ink-950/80 px-3 py-2 text-xs text-white">
          <div className="h-2 border-x-2 border-b-2 border-white" style={{ width: pxPerCm * 2 }} />
          <p className="mt-1">2 cm de pantalla ≈ {fmtInt(kmPerCm * 2)} km</p>
        </div>
      </div>
      <div className="min-w-0 space-y-4">
        <div className="glass rounded-3xl p-5">
          <p className="font-display text-4xl font-bold text-white">1:{fmtInt(scale)}</p>
          <p className="mt-1 text-sm text-slate-300">
            1 cm en el mapa son {fmtInt(scale)} cm en la realidad: <b>{kmPerCm >= 1 ? `${fmtInt(kmPerCm)} km` : `${fmtInt(kmPerCm * 1000)} m`}</b>.
          </p>
          <input type="range" min={0} max={SCALES.length - 1} value={k} onChange={(e) => setK(Number(e.target.value))} className="mt-4 w-full accent-mar" aria-label="Escala" />
          <div className="flex justify-between text-[10px] text-slate-500">
            <span>Escala grande (más detalle)</span>
            <span>Escala chica</span>
          </div>
          <p className="mt-3 text-xs text-slate-400">Suponiendo una pantalla de 96 puntos por pulgada; en tu monitor puede variar un poco.</p>
        </div>
        <div className="glass rounded-3xl p-5">
          <WikiCard title="Escala (cartografía)" compact showImage={false} />
        </div>
      </div>
    </div>
  )
}
