import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getRecord, navigate, saveRecord, useStore } from '../../store'
import { ErrorNote, Kbd, Spinner, useAsync, WikiCard } from '../../components/ui'
import { clearGameMarks, GAME_BY_ID, GAMES, yearScore, type GameDef, type Question } from './games'
import { matchAnswer, fmtKm, fmtYear } from '../../lib/text'
import { play } from '../../lib/sound'
import { focusCountry, onMapClick, queryAt, setData, setHoverMode, setLabels } from '../../map/core'

export default function PlayView() {
  const param = useStore((s) => s.param)
  const [gameId, filterFromParam] = (param ?? '').split(':')
  const game = GAME_BY_ID.get(gameId)
  if (!game) return <GameMenu />
  return <GameSetup key={param} game={game} initialFilter={filterFromParam} />
}

function GameMenu() {
  return (
    <div className="fixed inset-0 z-10 overflow-y-auto bg-ink-950/55 px-4 pb-10 pt-24 backdrop-blur-sm">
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
                className="group relative overflow-hidden rounded-3xl border border-white/10 bg-ink-800/80 p-5 text-left shadow-xl transition hover:-translate-y-1 hover:border-white/25 animate-fade-up"
                style={{ animationDelay: `${i * 50}ms` }}
              >
                <div className="absolute -right-6 -top-6 size-28 rounded-full opacity-30 blur-2xl transition group-hover:opacity-60" style={{ background: g.color }} />
                <span className="text-4xl" aria-hidden>{g.emoji}</span>
                <h2 className="mt-2 font-display text-xl font-bold text-white">{g.title}</h2>
                <p className="mt-1 text-sm text-slate-300">{g.desc}</p>
                <p className="mt-3 text-xs text-slate-500">{record ? `🏆 Récord: ${record}` : `Datos: ${g.source}`}</p>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function GameSetup({ game, initialFilter }: { game: GameDef; initialFilter?: string }) {
  const { data: filters } = useAsync(() => (game.filters ? game.filters() : Promise.resolve([])), [game.id])
  const [filter, setFilter] = useState(initialFilter ?? '')
  const [count, setCount] = useState(10)
  const [mode, setMode] = useState<'elegir' | 'escribir'>('elegir')
  const [started, setStarted] = useState(false)
  useEffect(() => {
    if (!filter && filters?.length) setFilter(filters[0].id)
  }, [filters, filter])

  if (started) return <GameRun game={game} filter={filter} count={count} mode={mode} onExit={() => setStarted(false)} />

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
          disabled={!!game.filters && !filter}
          onClick={() => {
            play('streak')
            setStarted(true)
          }}
        >
          ¡Empezar!
        </button>
        <p className="mt-3 text-center text-xs text-slate-500">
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
}

function GameRun({ game, filter, count, mode, onExit }: { game: GameDef; filter: string; count: number; mode: 'elegir' | 'escribir'; onExit: () => void }) {
  const setLens = useStore((s) => s.setLens)
  const openPanel = useStore((s) => s.openPanel)
  const { data: questions, loading, error } = useAsync(() => game.make({ count, filter }), [game.id, filter, count])
  const [i, setI] = useState(0)
  const [results, setResults] = useState<Result[]>([])
  const [answered, setAnswered] = useState<Result | null>(null)
  const [hintsUsed, setHintsUsed] = useState(0)
  const [streak, setStreak] = useState(0)
  const [typed, setTyped] = useState('')
  const [year, setYear] = useState(1800)
  const inputRef = useRef<HTMLInputElement>(null)
  const q = questions?.[i]
  const score = results.reduce((s, r) => s + r.points, 0)
  const done = !!questions && i >= questions.length

  // Preparar el mapa para el juego y dejarlo como estaba al salir.
  useEffect(() => {
    const prevLens = useStore.getState().lens
    openPanel(null)
    setLens(game.lens)
    setLabels(game.labels)
    setHoverMode(game.hover ?? [], false)
    return () => {
      clearGameMarks()
      setLabels(true)
      setHoverMode(null)
      setData('admin1', null)
      void focusCountry(null)
      setLens(prevLens)
    }
  }, [game, setLens, openPanel])

  // Mostrar cada pregunta.
  useEffect(() => {
    if (!q) return
    clearGameMarks()
    setLabels(game.labels)
    setTyped('')
    setHintsUsed(0)
    setYear(Math.round(((q.yearRange?.[0] ?? 1000) + (q.yearRange?.[1] ?? 2000)) / 2))
    q.onShow?.()
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [q, game.labels])

  const finish = useCallback(
    (r: Omit<Result, 'points'>, points?: number) => {
      if (!q || answered) return
      const pts = points ?? (r.ok ? Math.max(20, 100 - hintsUsed * 30) + Math.min(50, streak * 10) : 0)
      const res = { ...r, points: pts }
      setAnswered(res)
      setResults((prev) => [...prev, res])
      const newStreak = r.ok ? streak + 1 : 0
      setStreak(newStreak)
      play(r.ok ? (newStreak >= 3 && newStreak % 3 === 0 ? 'streak' : 'correct') : 'wrong')
      setLabels(true)
      q.onReveal?.(r.ok)
    },
    [q, answered, hintsUsed, streak],
  )

  // Clics en el mapa para las preguntas de ubicar.
  useEffect(() => {
    if (!q || q.kind !== 'map' || answered) return
    return onMapClick((e) => {
      const hit = queryAt(e.point, q.hitLayers ?? [])[0]
      const res = q.evaluate?.(hit, [e.lngLat.lng, e.lngLat.lat])
      if (res) finish({ q, ...res })
    })
  }, [q, answered, finish])

  const choose = (option: string) => {
    if (!q) return
    const ok = matchAnswer(option, q.accepted ?? [q.answer]).ok
    finish({ q, ok, guess: option })
  }
  const submitTyped = () => {
    if (!q || !typed.trim()) return
    const m = matchAnswer(typed, q.accepted ?? [q.answer])
    finish({ q, ok: m.ok, guess: typed + (m.ok && !m.exact ? ` (se escribe «${m.matched}»)` : '') })
  }
  const submitYear = () => {
    if (!q?.year && q?.year !== 0) return
    const pts = yearScore(year, q.year)
    finish({ q, ok: pts >= 60, guess: fmtYear(year), km: Math.abs(year - q.year) }, pts)
  }
  const next = () => {
    play('click')
    setAnswered(null)
    setI((x) => x + 1)
  }

  // Atajos de teclado.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!q) return
      if (answered && e.key === 'Enter') {
        e.preventDefault()
        next()
        return
      }
      if (answered) return
      if (e.target instanceof HTMLInputElement && e.target.type === 'text') return
      if (q.kind === 'text' && mode === 'elegir' && /^[1-4]$/.test(e.key) && q.options?.[Number(e.key) - 1]) choose(q.options[Number(e.key) - 1])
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
        <Spinner label="Armando preguntas con datos frescos…" />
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
  if (done) return <Summary game={game} results={results} score={score} onAgain={onExit} />
  if (!q) return null

  const progress = (i / questions.length) * 100
  return (
    <>
      {/* Pregunta */}
      <div className="pointer-events-none fixed inset-x-0 top-20 z-20 flex justify-center px-3">
        <div className="glass pointer-events-auto w-full max-w-xl rounded-3xl p-4 animate-fade-up" key={q.key}>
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
          <div className="mt-3 flex items-center gap-4">
            {q.image && <img src={q.image} alt="Bandera" className="h-20 w-auto rounded-lg border border-white/10 shadow-lg animate-pop" />}
            <div>
              <h2 className="font-display text-2xl font-bold leading-tight text-white">{q.prompt}</h2>
              {q.detail && <p className="text-sm text-slate-400">{q.detail}</p>}
            </div>
          </div>

          {!answered && q.kind === 'map' && <p className="mt-3 text-sm text-mar">👆 Tocá el mapa donde creas que está.</p>}

          {!answered && q.kind === 'text' && mode === 'elegir' && game.textModes !== false && (
            <OptionGrid options={q.options ?? []} onChoose={choose} />
          )}
          {!answered && q.kind === 'text' && (mode === 'escribir' || !game.textModes) && game.textModes && (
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
          {!answered && q.kind === 'text' && !game.textModes && <OptionGrid options={q.options ?? []} onChoose={choose} />}

          {!answered && q.kind === 'year' && (
            <div className="mt-3">
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={q.yearRange?.[0] ?? 0}
                  max={q.yearRange?.[1] ?? 2025}
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value))}
                  className="flex-1 accent-sol"
                  aria-label="Año"
                />
                <input
                  type="number"
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value))}
                  className="input w-28 text-center font-display text-lg"
                  aria-label="Año exacto"
                />
              </div>
              <button className="btn-primary mt-3 w-full" onClick={submitYear}>
                Es en {fmtYear(year)}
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
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-3">
          <div className={`glass pointer-events-auto w-full max-w-xl rounded-3xl p-4 ${answered.ok ? 'animate-pop' : 'animate-shake'}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className={`font-display text-2xl font-bold ${answered.ok ? 'text-selva' : 'text-coral'}`}>
                  {answered.ok ? '¡Bien!' : q.kind === 'year' ? 'Casi…' : 'No era esa'} {answered.points > 0 && <span className="text-base text-sol">+{answered.points}</span>}
                </p>
                <p className="text-sm text-slate-200">
                  {q.kind === 'year' ? (
                    <>
                      Fue en <b>{q.answer}</b>. Dijiste {answered.guess} ({answered.km} años de diferencia).
                    </>
                  ) : (
                    <>
                      Respuesta: <b>{q.answer}</b>
                      {answered.guess && !answered.ok && <> · Elegiste {answered.guess}</>}
                      {answered.km ? <> · a {fmtKm(answered.km)}</> : null}
                    </>
                  )}
                </p>
              </div>
              <button className="btn-primary shrink-0" onClick={next}>
                Seguir <Kbd>Enter</Kbd>
              </button>
            </div>
            {q.wiki && (
              <div className="mt-3 max-h-52 overflow-y-auto rounded-2xl bg-ink-950/40 p-3">
                <WikiCard title={q.wiki} compact showImage={false} />
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}

function OptionGrid({ options, onChoose }: { options: string[]; onChoose: (o: string) => void }) {
  return (
    <div className="mt-3 grid grid-cols-2 gap-2">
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

function Summary({ game, results, score, onAgain }: { game: GameDef; results: Result[]; score: number; onAgain: () => void }) {
  const ok = results.filter((r) => r.ok).length
  const isRecord = useMemo(() => saveRecord(game.id, score), [game.id, score])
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
        {results.some((r) => !r.ok) && (
          <div className="mt-4">
            <p className="text-xs uppercase tracking-wide text-slate-400">Para repasar</p>
            <ul className="mt-1 max-h-48 space-y-1 overflow-y-auto">
              {results
                .filter((r) => !r.ok)
                .map((r) => (
                  <li key={r.q.key}>
                    <button className="w-full rounded-xl px-2 py-1 text-left text-sm hover:bg-white/5" onClick={() => r.q.wiki && navigate('wiki', r.q.wiki)}>
                      <span className="text-slate-400">{r.q.prompt}</span> → <b className="text-white">{r.q.answer}</b>
                    </button>
                  </li>
                ))}
            </ul>
          </div>
        )}
        <div className="mt-5 flex gap-2">
          <button className="btn-primary flex-1" onClick={onAgain}>
            Jugar de nuevo
          </button>
          <button className="btn-ghost flex-1" onClick={() => navigate('jugar')}>
            Otros juegos
          </button>
        </div>
      </div>
    </div>
  )
}
