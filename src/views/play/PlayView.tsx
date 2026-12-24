import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { GeoJSONSource } from 'maplibre-gl'
import { getRecord, navigate, saveRecord, useStore } from '../../store'
import { ErrorNote, Kbd, Spinner, useAsync, WikiCard } from '../../components/ui'
import { clearGameMarks, GAME_BY_ID, GAMES, yearScore, type GameDef, type Question } from './games'
import { matchAnswer, fmtKm, fmtYear, normalize } from '../../lib/text'
import { play } from '../../lib/sound'
import {
  fitBounds,
  focusCountry,
  getCamera,
  getMap,
  onMapClick,
  pulseAt,
  queryAt,
  queryBox,
  setCamera,
  setData,
  setHoverMode,
  setLabels,
  setLeanMap,
  setPins,
  setQuizLine,
  type Camera,
  type ScreenArea,
} from '../../map/core'

// Una sola partida por pestaña. La promesa también se conserva si salimos en plena carga.
interface Run {
  param: string
  filter: string
  count: number
  mode: 'elegir' | 'escribir'
  batch: ReturnType<typeof makeQuestions>
  resumed?: boolean
  camera?: Camera | null
  i: number
  results: Result[]
  hintsUsed: number
  streak: number
  typed: string
  year?: number | ''
}

let activeRun: Run | null = null
const PAUSE_MS = 400
const shortScreen = '[@media(max-height:520px)]:max-h-[calc(100dvh-8rem)] [@media(max-height:520px)]:w-[32vw] [@media(max-height:520px)]:overflow-y-auto [@media(max-height:520px)]:wrap-anywhere'

export default function PlayView() {
  const param = useStore((s) => s.param)
  // La barra lleva a #/jugar sin indicar un juego. Un enlace a otro juego abre su configuración.
  const target = param ?? activeRun?.param ?? ''
  const [gameId, filterFromParam] = target.split(':')
  const game = GAME_BY_ID.get(gameId)
  if (!game) return <GameMenu />
  return <GameSetup key={target} param={param} game={game} initialFilter={filterFromParam} />
}

function GameMenu() {
  return (
    <div className="fixed inset-0 z-10 overflow-y-auto bg-ink-950/70 px-4 pb-10 pt-24 backdrop-blur-sm">
      <div className="mx-auto max-w-5xl">
        <h1 className="font-display text-4xl font-bold text-white md:text-5xl">
          ¿Jugamos? <span className="text-gradient">Poné a prueba tu mapa mental</span>
        </h1>
        <p className="mt-2 text-slate-300">Todas las preguntas salen de datos reales que se consultan en el momento: nunca se repite igual.</p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {GAMES.map((g, i) => {
            const record = getRecord(g.id)
            return (
              <button
                key={g.id}
                onClick={() => {
                  play('open')
                  navigate('jugar', g.id)
                }}
                className="group relative overflow-hidden rounded-3xl border border-white/10 bg-ink-800/90 p-5 text-left shadow-xl transition hover:-translate-y-1 hover:border-white/25 animate-fade-up"
                style={{ animationDelay: `${i * 50}ms` }}
              >
                <div className="absolute -right-6 -top-6 size-28 rounded-full opacity-30 blur-2xl transition group-hover:opacity-60" style={{ background: g.color }} />
                <span className="text-4xl" aria-hidden>{g.emoji}</span>
                <h2 className="mt-2 font-display text-xl font-bold text-white">{g.title}</h2>
                <p className="mt-1 text-sm text-slate-300">{g.desc}</p>
                <p className="mt-3 text-xs text-slate-400">{record ? `🏆 Récord: ${record}` : `Datos: ${g.source}`}</p>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function GameSetup({ game, param, initialFilter }: { game: GameDef; param: string | null; initialFilter?: string }) {
  const [run, setRun] = useState(() => (!param || activeRun?.param === param ? activeRun : null))
  const { data: filters } = useAsync(() => (!run && param && game.filters ? game.filters() : Promise.resolve([])), [game.id, run, param])
  const [selected, setFilter] = useState(run?.filter ?? initialFilter ?? '')
  const [count, setCount] = useState(run?.count ?? 10)
  const [mode, setMode] = useState<Run['mode']>(run?.mode ?? 'elegir')
  // Sin filtro, o con uno que no existe (una dirección escrita a mano: #/jugar/donde:Narnia), va el primero.
  const filter = filters?.length && !filters.some((f) => f.id === selected) ? filters[0].id : selected

  const exit = () => {
    activeRun = null
    setRun(null)
  }
  if (run) return <GameRun game={game} run={run} onExit={exit} />
  if (!param) return <GameMenu />

  return (
    <div className="fixed inset-0 z-10 grid place-items-center overflow-y-auto bg-ink-950/55 px-4 pt-20 backdrop-blur-sm">
      <div className="glass w-full max-w-lg rounded-3xl p-6 animate-pop">
        <button className="text-sm font-semibold text-mar hover:underline" onClick={() => navigate('jugar')}>
          ← Juegos
        </button>
        <div className="mt-2 flex items-center gap-3">
          <span className="text-5xl" aria-hidden>{game.emoji}</span>
          <div>
            <h1 className="font-display text-3xl font-bold text-white">{game.title}</h1>
            <p className="text-sm text-slate-300">{game.desc}</p>
          </div>
        </div>
        {game.filters && (
          <label className="mt-5 block">
            <span className="text-xs uppercase tracking-wide text-slate-400">{game.id === 'provincias' ? 'País' : 'Región'}</span>
            {filters ? (
              <select className="input mt-1" value={filter} onChange={(e) => setFilter(e.target.value)}>
                {filters.map((f) => (
                  <option key={f.id} value={f.id} className="bg-ink-900">
                    {f.label}
                  </option>
                ))}
              </select>
            ) : (
              <Spinner />
            )}
          </label>
        )}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <label>
            <span className="text-xs uppercase tracking-wide text-slate-400">Preguntas</span>
            <select className="input mt-1" value={count} onChange={(e) => setCount(Number(e.target.value))}>
              {[5, 10, 15, 20].map((n) => (
                <option key={n} value={n} className="bg-ink-900">
                  {n}
                </option>
              ))}
            </select>
          </label>
          {game.textModes && (
            <div>
              <span className="text-xs uppercase tracking-wide text-slate-400">Respondo…</span>
              <div className="mt-1 flex gap-1 rounded-xl bg-ink-950/60 p-1">
                {(['elegir', 'escribir'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => {
                      play('tick')
                      setMode(m)
                    }}
                    className={`flex-1 rounded-lg py-1.5 text-sm font-semibold ${mode === m ? 'bg-white/15 text-white' : 'text-slate-400'}`}
                  >
                    {m === 'elegir' ? '👆 Eligiendo' : '⌨️ Escribiendo'}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <button
          className="btn-primary mt-6 w-full py-3 text-base"
          disabled={!!game.filters && !filters?.some((f) => f.id === filter)}
          onClick={() => {
            play('streak')
            const batch = makeQuestions(game, count, filter)
            setRun({ param, filter, count, mode, batch, i: 0, results: [], hintsUsed: 0, streak: 0, typed: '' })
          }}
        >
          ¡Empezar!
        </button>
        <p className="solo-teclado mt-3 text-center text-xs text-slate-400">
          Atajos: <Kbd>1</Kbd>–<Kbd>4</Kbd> elegir · <Kbd>Enter</Kbd> confirmar/seguir · <Kbd>P</Kbd> pista
        </p>
      </div>
    </div>
  )
}

interface Result {
  q: Question
  ok: boolean
  points: number
  guess?: string
  km?: number
  click?: [number, number]
}

/** Margen del toque, en píxeles de pantalla: igual con cualquier zoom. Si cayó sobre otro lugar, el margen es chico. */
function touchMargin(onOther: boolean) {
  const finger = window.matchMedia('(pointer: coarse)').matches
  return onOther ? (finger ? 12 : 6) : finger ? 36 : 24
}

/** La parte del mapa que no tapan los carteles del juego. */
function freeArea(top: HTMLElement | null, bottom: HTMLElement | null): ScreenArea {
  const h = window.innerHeight
  const ask = top?.getBoundingClientRect()
  const result = bottom?.getBoundingClientRect()
  if (ask && result && ask.right < result.left) {
    // En el celular acostado quedan libres el centro del mapa y el espacio para el nombre.
    return { top: 80, bottom: 72, left: ask.right + 16, right: window.innerWidth - result.left + 16 }
  }
  // De costado y abajo hay lugar extra para que el nombre que se pone debajo del punto no quede cortado.
  const side = window.innerWidth > 900 ? 120 : 64
  let t = (ask?.bottom ?? 72) + 16 // sin cartel arriba, queda la barra de la app
  let b = h - (result?.top ?? h) + 36
  const room = h - t - b
  if (room < 140) {
    const cut = (140 - room) / 2
    t = Math.max(8, t - cut)
    b = Math.max(8, b - cut)
  }
  return { top: t, bottom: b, left: side, right: side }
}

/** Agranda el recuadro para que entre también el toque (corrido una vuelta si cruza el meridiano 180). */
function withPoint([[w, s], [e, n]]: [[number, number], [number, number]], [x, y]: [number, number]): [[number, number], [number, number]] {
  const mid = (w + e) / 2
  let lon = x
  while (lon - mid > 180) lon -= 360
  while (mid - lon > 180) lon += 360
  return [
    [Math.min(w, lon), Math.min(s, y)],
    [Math.max(e, lon), Math.max(n, y)],
  ]
}

/** Lleva el mapa a la respuesta de una pregunta de ubicar: nombre, pulso y encuadre (con el toque, si fue cerca). */
function frameAnswer(r: Result, area: () => ScreenArea): () => void {
  if (!r.q.reveal) return () => {}
  const { bounds, label, name } = r.q.reveal
  if (name) setPins([{ coord: label, label: name, color: '#22c55e', r: 5 }])
  void pulseAt(label)
  const frame = requestAnimationFrame(() => {
    // El toque entra en el encuadre si quedó cerca; si fue en la otra punta del mundo, manda la respuesta.
    const target = r.click && !r.ok && (r.km ?? 0) < 2500 ? withPoint(bounds, r.click) : bounds
    void fitBounds(target, { area: area(), maxZoom: 5, duration: 900, sound: false })
  })
  return () => cancelAnimationFrame(frame)
}

async function makeQuestions(game: GameDef, count: number, filter: string) {
  const questions = await game.make({ count, filter })
  // Provincias carga su capa en make, no en onShow. Guardamos los mismos polígonos para la vuelta.
  if (game.id === 'provincias' && questions.length) {
    const map = getMap()
    const source = map?.getSource<GeoJSONSource>('admin1')
    const focus = map?.getGlobalState().focus
    if (source && typeof focus === 'string') {
      const shapes = await source.getData()
      return {
        questions,
        restore() {
          setData('admin1', shapes)
          setData('admin1-labels', null)
          setData('admin1-capitals', null)
          void focusCountry(focus)
        },
      }
    }
  }
  return { questions }
}

function GameRun({ game, run, onExit }: { game: GameDef; run: Run; onExit: () => void }) {
  const setLens = useStore((s) => s.setLens)
  const openPanel = useStore((s) => s.openPanel)
  const { mode } = run
  const { data, loading, error } = useAsync(() => run.batch, [run.batch])
  const questions = data?.questions
  const [i, setI] = useState(run.i)
  const [results, setResults] = useState(run.results)
  const answered = results[i]
  const [hintsUsed, setHintsUsed] = useState(run.hintsUsed)
  const [streak, setStreak] = useState(run.streak)
  const [typed, setTyped] = useState(run.typed)
  const [pickedYear, setYear] = useState(run.year)
  const readyAt = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const askRef = useRef<HTMLDivElement>(null)
  const resultRef = useRef<HTMLDivElement>(null)
  const cameraBefore = useRef<Camera | null>(run.camera ?? null)
  const q = questions?.[i]
  const year = pickedYear ?? Math.round(((q?.yearRange?.[0] ?? 1000) + (q?.yearRange?.[1] ?? 2000)) / 2)
  const score = results.reduce((s, r) => s + r.points, 0)
  const done = !!questions && i >= questions.length

  useLayoutEffect(() => {
    activeRun = done || error ? null : { ...run, resumed: true, i, results, hintsUsed, streak, typed, year: pickedYear }
  }, [run, done, error, i, results, hintsUsed, streak, typed, pickedYear])

  // Desde que aparece cada cartel, sin reiniciar la espera al escribir o pedir una pista.
  useLayoutEffect(() => {
    readyAt.current = performance.now() + PAUSE_MS
  }, [q, answered, i])

  // Preparar el mapa para el juego y dejarlo como estaba al salir.
  useEffect(() => {
    const prevLens = useStore.getState().lens
    openPanel(null)
    setLens(game.lens)
    setLabels(game.labels)
    void setLeanMap(true)
    setHoverMode(game.hover ?? [], false)
    return () => {
      if (activeRun?.batch === run.batch) activeRun.camera = cameraBefore.current ?? getCamera()
      clearGameMarks()
      void setLeanMap(false)
      setLabels(true)
      setHoverMode(null)
      setData('admin1', null)
      void focusCountry(null)
      setLens(prevLens)
    }
  }, [game, run, setLens, openPanel])

  useEffect(() => {
    if (run.resumed) data?.restore?.()
  }, [run, data])

  // Mostrar cada pregunta.
  useEffect(() => {
    if (!q) return
    clearGameMarks()
    // Si al responder la anterior el mapa fue a mostrar la respuesta, vuelve a donde estaba.
    if (cameraBefore.current) void setCamera(cameraBefore.current)
    if (!run.results[i]) cameraBefore.current = null
    setLabels(game.labels)
    q.onShow?.()
    const frame = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [q, game.labels, run, i])

  const finish = useCallback(
    (r: Omit<Result, 'points'>, points?: number) => {
      if (!q || answered || performance.now() < readyAt.current) return
      readyAt.current = Infinity
      const pts = points ?? (r.ok ? Math.max(20, 100 - hintsUsed * 30) + Math.min(50, streak * 10) : 0)
      const res = { ...r, points: pts }
      setResults((prev) => [...prev, res])
      const newStreak = r.ok ? streak + 1 : 0
      setStreak(newStreak)
      play(r.ok ? (newStreak >= 3 && newStreak % 3 === 0 ? 'streak' : 'correct') : 'wrong')
    },
    [q, answered, hintsUsed, streak],
  )

  // Clics en el mapa para las preguntas de ubicar.
  useEffect(() => {
    if (!q || q.kind !== 'map' || answered) return
    return onMapClick((e) => {
      // evaluate también pinta el mapa.
      if (performance.now() < readyAt.current) return
      const layers = q.hitLayers ?? []
      const exact = queryAt(e.point, layers)[0]
      // Un toque cerca de la respuesta cuenta (islas chicas, bordes, mapa sin zoom).
      const near = q.isTarget ? queryBox(e.point, layers, touchMargin(!!exact)).find(q.isTarget) : undefined
      const click: [number, number] = [e.lngLat.lng, e.lngLat.lat]
      const res = q.evaluate?.(near ?? exact, click)
      if (res) finish({ q, ...res, click })
    })
  }, [q, answered, finish])

  // Al responder, el mapa muestra enseguida dónde estaba la respuesta (y el toque, si fue un error),
  // en la parte que no tapan los carteles.
  useEffect(() => {
    if (!answered || !q) return
    setLabels(true)
    q.onReveal?.(answered.ok)
    if (!q.reveal) return
    if (run.results[i] && !answered.ok && answered.click) setQuizLine(answered.click, q.reveal.label)
    cameraBefore.current ??= getCamera()
    return frameAnswer(answered, () => freeArea(askRef.current, resultRef.current))
  }, [answered, q, run, i])

  const choose = (option: string) => {
    if (!q) return
    // Al elegir no se perdonan errores de tipeo: «Austria» no puede valer por «Australia».
    const ok = (q.accepted ?? [q.answer]).some((a) => normalize(a) === normalize(option))
    finish({ q, ok, guess: option })
  }
  const submitTyped = () => {
    if (!q || !typed.trim()) return
    const m = matchAnswer(typed, q.accepted ?? [q.answer], q.rivals)
    finish({ q, ok: m.ok, guess: typed + (m.ok && !m.exact ? ` (se escribe «${m.matched}»)` : '') })
  }
  const submitYear = () => {
    if ((!q?.year && q?.year !== 0) || year === '') return
    const [lo, hi] = q.yearRange ?? [-Infinity, Infinity]
    const guess = Math.max(lo, Math.min(hi, Math.round(year)))
    const pts = yearScore(guess, q.year)
    finish({ q, ok: pts >= 60, guess: fmtYear(guess), km: Math.abs(guess - q.year) }, pts)
  }
  const next = () => {
    if (!answered || performance.now() < readyAt.current) return
    readyAt.current = Infinity
    play('click')
    setTyped('')
    setHintsUsed(0)
    setYear(undefined)
    setI(i + 1)
  }

  // Atajos de teclado.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!q) return
      if (e.repeat) {
        if (e.key === 'Enter') e.preventDefault()
        return
      }
      if (answered && e.key === 'Enter') {
        e.preventDefault()
        next()
        return
      }
      if (answered) return
      if (e.target instanceof HTMLInputElement && e.target.type === 'text') return
      if (q.kind === 'text' && (!game.textModes || mode === 'elegir') && /^[1-4]$/.test(e.key) && q.options?.[Number(e.key) - 1]) choose(q.options[Number(e.key) - 1])
      if ((e.key === 'p' || e.key === 'P') && q.hints && hintsUsed < q.hints.length) {
        play('hint')
        setHintsUsed((h) => h + 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  useEffect(() => {
    if (done && questions?.length) play('finish')
  }, [done, questions?.length])

  if (loading)
    return (
      <Overlay>
        <Spinner label={game.loadingText ?? 'Armando preguntas con datos frescos…'} />
      </Overlay>
    )
  if (error || !questions?.length)
    return (
      <Overlay>
        <ErrorNote text="No pude armar las preguntas (¿sin conexión o sin datos para esa opción?)." />
        <button className="btn-ghost mt-3" onClick={onExit}>
          Volver
        </button>
      </Overlay>
    )
  if (done) {
    const leave = (again: boolean) => {
      onExit()
      navigate('jugar', again ? run.param : null)
    }
    return <Summary game={game} results={results} score={score} onLeave={leave} />
  }
  if (!q) return null

  const progress = (i / questions.length) * 100
  return (
    <>
      {/* Pregunta */}
      <div className="pointer-events-none fixed inset-x-0 top-20 z-20 flex justify-center px-3 [@media(max-height:520px)]:justify-start">
        <div ref={askRef} className={`glass pointer-events-auto w-full max-w-xl rounded-3xl p-4 animate-fade-up ${shortScreen}`} key={q.key}>
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>
              {game.emoji} {game.title} · {i + 1}/{questions.length}
            </span>
            <span className="flex items-center gap-3">
              {streak >= 2 && <span className="font-bold text-sol animate-pop">🔥 Racha x{streak}</span>}
              <span className="font-bold text-white">{score} pts</span>
              <button className="text-slate-400 hover:text-white" onClick={onExit} aria-label="Salir del juego">
                ✕
              </button>
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${progress}%`, background: game.color }} />
          </div>
          <div className="mt-3 flex items-center gap-4 [@media(max-height:520px)]:flex-wrap">
            {q.image && <img src={q.image} alt="Bandera" className="h-20 w-auto rounded-lg border border-white/10 shadow-lg animate-pop" />}
            <div>
              <h2 className="font-display text-2xl font-bold leading-tight text-white">{q.prompt}</h2>
              {q.detail && <p className="text-sm text-slate-400">{q.detail}</p>}
            </div>
          </div>

          {!answered && q.kind === 'map' && <p className="mt-3 text-sm text-mar">👆 Tocá el mapa donde creas que está.</p>}

          {!answered && q.kind === 'text' && (!game.textModes || mode === 'elegir') && <OptionGrid options={q.options ?? []} onChoose={choose} />}
          {!answered && q.kind === 'text' && game.textModes && mode === 'escribir' && (
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                submitTyped()
              }}
            >
              <input ref={inputRef} type="text" className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Escribí tu respuesta…" autoComplete="off" />
              <button className="btn-primary">OK</button>
            </form>
          )}

          {!answered && q.kind === 'year' && (
            <div className="mt-3">
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={q.yearRange?.[0] ?? 0}
                  max={q.yearRange?.[1] ?? 2025}
                  value={year === '' ? Math.round(((q.yearRange?.[0] ?? 0) + (q.yearRange?.[1] ?? 2025)) / 2) : year}
                  onChange={(e) => setYear(Number(e.target.value))}
                  className="flex-1 accent-sol [@media(max-height:520px)]:min-w-0"
                  aria-label="Año"
                />
                <input
                  type="number"
                  value={year}
                  onChange={(e) => setYear(e.target.value === '' ? '' : Number(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return
                    // Que el mismo Enter no llegue al atajo de "Seguir" y salte la respuesta sin mostrarla.
                    e.preventDefault()
                    e.stopPropagation()
                    if (!e.repeat) submitYear()
                  }}
                  className="input w-28 text-center font-display text-lg"
                  aria-label="Año exacto"
                />
              </div>
              <button className="btn-primary mt-3 w-full" onClick={submitYear} disabled={year === ''}>
                {year === '' ? 'Escribí un año' : `Es en ${fmtYear(year)}`}
              </button>
            </div>
          )}

          {!answered && q.hints && q.hints.length > 0 && (
            <div className="mt-3">
              {q.hints.slice(0, hintsUsed).map((h) => (
                <p key={h} className="text-sm text-sol animate-fade-up">
                  💡 {h}
                </p>
              ))}
              {hintsUsed < q.hints.length && (
                <button
                  className="mt-1 text-xs font-semibold text-slate-400 hover:text-sol"
                  onClick={() => {
                    play('hint')
                    setHintsUsed((h) => h + 1)
                  }}
                >
                  💡 Pedir una pista (−30 pts)
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Resultado */}
      {answered && (
        <div className="pointer-events-none fixed inset-x-0 bottom-11 z-30 flex justify-center px-3 lg:bottom-4 [@media(max-height:520px)]:justify-end">
          <div ref={resultRef} className={`glass pointer-events-auto w-full max-w-xl rounded-3xl p-4 ${shortScreen} ${answered.ok ? 'animate-pop' : 'animate-shake'}`}>
            <div className="flex items-start justify-between gap-3 [@media(max-height:520px)]:flex-col">
              <div>
                <p className={`font-display text-2xl font-bold ${answered.ok ? 'text-selva' : 'text-coral'}`}>
                  {answered.ok ? '¡Bien!' : q.kind === 'year' ? 'Casi…' : 'No era esa'} {answered.points > 0 && <span className="text-base text-sol">+{answered.points}</span>}
                </p>
                <p className="text-sm text-slate-200">
                  {q.kind === 'year' ? (
                    <>
                      Fue en <b>{q.answer}</b> · dijiste {answered.guess} ({answered.km === 0 ? '¡exacto!' : `${answered.km} años de diferencia`})
                    </>
                  ) : (
                    <>
                      Respuesta: <b>{q.answer}</b>
                      {answered.guess && !answered.ok && <> · {q.kind === 'map' ? 'Tocaste' : 'Elegiste'} {answered.guess}</>}
                      {answered.km ? <> · a {fmtKm(answered.km)}</> : null}
                    </>
                  )}
                </p>
              </div>
              <button className="btn-primary shrink-0" onClick={next}>
                Seguir <Kbd onButton>Enter</Kbd>
              </button>
            </div>
            {q.wiki && (q.kind === 'map' ? <MoreAbout title={q.wiki} key={q.key} /> : <WikiBox title={q.wiki} />)}
          </div>
        </div>
      )}
    </>
  )
}

function WikiBox({ title }: { title: string }) {
  return (
    <div className="mt-3 max-h-52 overflow-y-auto rounded-2xl bg-ink-950/40 p-3">
      <WikiCard title={title} compact showImage={false} />
    </div>
  )
}

/** En los juegos de mapa el texto queda plegado, para que el cartel no tape la respuesta. */
function MoreAbout({ title }: { title: string }) {
  const [open, setOpen] = useState(false)
  if (open) return <WikiBox title={title} />
  return (
    <button
      className="mt-2 text-sm font-semibold text-slate-400 hover:text-white"
      onClick={() => {
        play('tick')
        setOpen(true)
      }}
    >
      📖 Leer sobre {title}
    </button>
  )
}

function OptionGrid({ options, onChoose }: { options: string[]; onChoose: (o: string) => void }) {
  return (
    <div className="mt-3 grid grid-cols-2 gap-2 [@media(max-height:520px)]:grid-cols-1">
      {options.map((o, k) => (
        <button
          key={o}
          onClick={() => onChoose(o)}
          className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-3 py-2.5 text-left text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:border-mar/60 hover:bg-mar/15"
        >
          <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-white/10 text-xs text-slate-300">{k + 1}</span>
          {o}
        </button>
      ))}
    </div>
  )
}

function Overlay({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-20 grid place-items-center bg-ink-950/40 px-4">
      <div className="glass rounded-3xl p-6">{children}</div>
    </div>
  )
}

function Summary({ game, results, score, onLeave }: { game: GameDef; results: Result[]; score: number; onLeave: (again: boolean) => void }) {
  const ok = results.filter((r) => r.ok).length
  const isRecord = useMemo(() => saveRecord(game.id, score), [game.id, score])
  const missed = useMemo(() => results.filter((r) => !r.ok), [results])
  const [looking, setLooking] = useState<number | null>(null)
  if (looking !== null && missed[looking]) return <Review items={missed} index={looking} onMove={setLooking} onBack={() => setLooking(null)} />
  const pct = Math.round((ok / results.length) * 100)
  const msg = pct === 100 ? '¡Perfecto! 🌟' : pct >= 80 ? '¡Muy bien!' : pct >= 50 ? 'Bien, vas aprendiendo' : 'Ahora ya sabés más que antes'
  return (
    <div className="fixed inset-0 z-20 grid place-items-center overflow-y-auto bg-ink-950/50 px-4 pt-20 backdrop-blur-sm">
      <div className="glass w-full max-w-lg rounded-3xl p-6 animate-pop">
        <p className="text-5xl" aria-hidden>{pct >= 80 ? '🏆' : pct >= 50 ? '🎉' : '📚'}</p>
        <h2 className="mt-2 font-display text-3xl font-bold text-white">{msg}</h2>
        <p className="mt-1 text-slate-300">
          {ok} de {results.length} correctas · <b className="text-sol">{score} puntos</b>
          {isRecord && <span className="ml-2 chip bg-sol/20 text-sol animate-pop">¡Nuevo récord!</span>}
        </p>
        {missed.length > 0 && (
          <div className="mt-4">
            <p className="text-xs uppercase tracking-wide text-slate-400">Para repasar · tocá una para verla en el mapa</p>
            <ul className="mt-1 max-h-48 space-y-1 overflow-y-auto">
              {missed.map((r, k) => (
                <li key={r.q.key}>
                  <button
                    className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm hover:bg-white/5"
                    onClick={() => {
                      play('tick')
                      setLooking(k)
                    }}
                  >
                    <span className="flex-1">
                      <span className="text-slate-400">{r.q.prompt}</span> → <b className="text-white">{r.q.answer}</b>
                    </span>
                    <span className="shrink-0 text-xs font-semibold text-mar" aria-hidden>
                      🗺️ Ver
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-5 flex gap-2">
          <button className="btn-primary flex-1" onClick={() => onLeave(true)}>
            Jugar de nuevo
          </button>
          <button className="btn-ghost flex-1" onClick={() => onLeave(false)}>
            Otros juegos
          </button>
        </div>
      </div>
    </div>
  )
}

/** Repaso de las que no salieron: el mapa muestra cada respuesta (y dónde se tocó), sin salir del juego. */
function Review({ items, index, onMove, onBack }: { items: Result[]; index: number; onMove: (i: number) => void; onBack: () => void }) {
  const r = items[index]
  const cardRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    clearGameMarks()
    r.q.onShow?.()
    r.q.onReveal?.(r.ok)
    if (r.q.reveal && r.click) setQuizLine(r.click, r.q.reveal.label)
    return frameAnswer(r, () => freeArea(null, cardRef.current))
  }, [r])
  const move = (k: number) => {
    play('click')
    onMove(k)
  }
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-11 z-30 flex justify-center px-3 lg:bottom-4">
      <div ref={cardRef} className="glass pointer-events-auto w-full max-w-xl rounded-3xl p-4 animate-fade-up">
        <div className="flex items-center justify-between gap-3 text-xs text-slate-400">
          <span>
            Para repasar · {index + 1} de {items.length}
          </span>
          <button className="font-semibold hover:text-white" onClick={onBack}>
            ← Volver al resumen
          </button>
        </div>
        <div className="mt-2 flex items-center gap-3">
          {r.q.image && <img src={r.q.image} alt="Bandera" className="h-12 w-auto rounded-md border border-white/10" />}
          <div>
            <p className="text-sm text-slate-400">{r.q.prompt}</p>
            <p className="font-display text-2xl font-bold text-white">{r.q.answer}</p>
          </div>
        </div>
        {(r.guess || r.km) && (
          <p className="text-sm text-slate-300">
            {r.q.kind === 'year' ? (
              <>
                Dijiste {r.guess} ({r.km} años de diferencia)
              </>
            ) : (
              <>
                {r.guess && <>{r.q.kind === 'map' ? 'Tocaste' : 'Elegiste'} {r.guess}</>}
                {r.guess && r.km ? ' · ' : ''}
                {r.km ? <>{r.guess ? 'a' : 'Tu toque quedó a'} {fmtKm(r.km)}</> : null}
              </>
            )}
          </p>
        )}
        {r.q.wiki && <MoreAbout title={r.q.wiki} key={r.q.key} />}
        {items.length > 1 && (
          <div className="mt-3 flex gap-2">
            <button className="btn-ghost flex-1" disabled={index === 0} onClick={() => move(index - 1)}>
              ‹ Anterior
            </button>
            <button className="btn-primary flex-1" disabled={index === items.length - 1} onClick={() => move(index + 1)}>
              Siguiente ›
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
