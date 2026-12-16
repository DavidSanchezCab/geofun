import { useEffect, useState } from 'react'
import { navigate, useStore } from '../store'
import { loadCountries } from '../lib/geo'
import { play } from '../lib/sound'

const SEEN_KEY = 'geofun-bienvenida'

const TIPS: { icon: string; text: string; action?: () => void }[] = [
  { icon: '🧭', text: 'Tocá un país: ficha, provincias con sus capitales y línea de tiempo.' },
  { icon: '⛰️', text: 'Cambiá de lente a la izquierda: físico, océano, satélite, noche o historia.' },
  { icon: '🎮', text: 'Jugá: ubicar países, capitales, banderas, ríos, accidentes geográficos…', action: () => navigate('jugar') },
  { icon: '📚', text: 'En la wiki está el glosario: ¿cabo o península? ¿golfo o bahía?', action: () => navigate('wiki') },
]

/** Aviso de carga mientras llegan los datos y bienvenida la primera vez. */
export function Welcome() {
  const view = useStore((s) => s.view)
  const mapReady = useStore((s) => s.mapReady)
  const [dataReady, setDataReady] = useState(false)
  const [open, setOpen] = useState(() => !localStorage.getItem(SEEN_KEY))

  useEffect(() => {
    let alive = true
    loadCountries()
      .then(() => alive && setDataReady(true))
      .catch(() => alive && setDataReady(true))
    return () => {
      alive = false
    }
  }, [])

  const close = (then?: () => void) => {
    play('streak')
    localStorage.setItem(SEEN_KEY, '1')
    setOpen(false)
    then?.()
  }

  const loading = !mapReady || !dataReady
  return (
    <>
      {loading && view === 'explorar' && (
        <div className="pointer-events-none fixed left-1/2 top-20 z-30 -translate-x-1/2">
          <div className="glass flex items-center gap-2 rounded-full px-4 py-1.5 text-sm text-slate-200">
            <span className="animate-float" aria-hidden>🌍</span> Cargando el mundo…
          </div>
        </div>
      )}
      {open && view === 'explorar' && !loading && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-ink-950/40 px-4" role="dialog" aria-modal="true" aria-labelledby="bienvenida">
          <div className="glass w-full max-w-md rounded-3xl p-6 animate-pop">
            <p className="text-4xl" aria-hidden>👋</p>
            <h2 id="bienvenida" className="mt-2 font-display text-3xl font-bold text-white">
              Bienvenido a <span className="text-gradient">geofun</span>
            </h2>
            <p className="mt-1 text-sm text-slate-300">Todo lo que vas a ver sale en vivo de Wikipedia, Wikidata, la NASA y otros datos abiertos.</p>
            <ul className="mt-4 space-y-2">
              {TIPS.map((t) => (
                <li key={t.icon}>
                  <button
                    onClick={() => (t.action ? close(t.action) : undefined)}
                    className={`flex w-full items-start gap-3 rounded-2xl bg-white/[0.04] p-3 text-left text-sm text-slate-200 ${t.action ? 'hover:bg-white/10' : 'cursor-default'}`}
                  >
                    <span className="text-xl" aria-hidden>{t.icon}</span>
                    {t.text}
                  </button>
                </li>
              ))}
            </ul>
            <button className="btn-primary mt-5 w-full py-3 text-base" onClick={() => close()}>
              ¡Vamos!
            </button>
          </div>
        </div>
      )}
    </>
  )
}
