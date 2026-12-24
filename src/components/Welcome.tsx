import { useEffect, useState } from 'react'
import { navigate, useStore } from '../store'
import { loadCountries } from '../lib/geo'
import { play } from '../lib/sound'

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
  const open = useStore((s) => s.welcome)
  const closeWelcome = useStore((s) => s.closeWelcome)
  const [data, setData] = useState<'cargando' | 'lista' | 'fallo'>('cargando')

  useEffect(() => {
    let alive = true
    loadCountries()
      .then(() => alive && setData('lista'))
      .catch(() => alive && setData('fallo'))
    return () => {
      alive = false
    }
  }, [])

  // El mapa pide los países una sola vez, al nacer. Por eso, cuando por fin bajan (y ya quedaron guardados),
  // se recarga la página: así nace de nuevo con todo. Recargar antes, sin red, dejaría sin app a quien prueba.
  const retry = () => {
    play('click')
    setData('cargando')
    loadCountries()
      .then(() => location.reload())
      .catch(() => setData('fallo'))
  }

  const close = (then?: () => void) => {
    play('streak')
    closeWelcome()
    then?.()
  }

  const failed = data === 'fallo'
  const loading = !failed && (!mapReady || data === 'cargando')
  return (
    <>
      {failed && view === 'explorar' && (
        <div className="fixed inset-x-4 top-20 z-30 mx-auto max-w-md" role="alert">
          <div className="glass rounded-3xl p-5 text-center animate-pop">
            <p className="font-display text-xl font-bold text-white">No pude descargar los países</p>
            <p className="mt-1 text-sm text-slate-300">Sin ellos el globo queda vacío. Revisá la conexión y probá de nuevo.</p>
            <button className="btn-primary mt-4" onClick={retry}>
              Reintentar
            </button>
          </div>
        </div>
      )}
      {loading && view === 'explorar' && (
        <div className="pointer-events-none fixed left-1/2 top-20 z-30 -translate-x-1/2">
          <div className="glass flex items-center gap-2 rounded-full px-4 py-1.5 text-sm text-slate-200">
            <span className="animate-float" aria-hidden>🌍</span> Cargando el mundo…
          </div>
        </div>
      )}
      {open && view === 'explorar' && !loading && !failed && (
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
