import { Component, type ReactNode } from 'react'
import { isChunkLoadError } from '../lib/errors'

/** Si una pantalla se rompe al dibujar (un dato raro de Wikidata, por ejemplo), se muestra un aviso con salida
 * en vez de dejar la app entera en blanco. `resetKey`: al cambiar de sección se vuelve a intentar. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null; key?: string }> {
  state: { error: Error | null; key?: string } = { error: null, key: this.props.resetKey }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  static getDerivedStateFromProps(props: { resetKey?: string }, state: { error: Error | null; key?: string }) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null
  }

  componentDidCatch(error: Error) {
    console.error('[geofun] una pantalla se rompió:', error)
  }

  render() {
    if (!this.state.error) return this.props.children
    // Una sección que no se pudo bajar (se publicó una versión nueva o se cortó la red): React guarda ese fallo y
    // reintentar no sirve, hay que recargar la página.
    const stale = isChunkLoadError(this.state.error)
    return (
      <div className="fixed inset-0 z-20 grid place-items-center px-4" role="alert">
        <div className="glass max-w-md rounded-3xl p-6 text-center">
          <p className="text-4xl" aria-hidden>🧭</p>
          <p className="mt-2 font-display text-xl text-white">{stale ? 'No pude abrir esta sección' : 'Algo se rompió en esta pantalla'}</p>
          <p className="mt-1 text-sm text-slate-300">
            {stale ? 'Puede que haya una versión nueva de geofun o que se haya cortado la conexión.' : 'Puede ser un dato raro de alguna fuente. El resto de la app sigue andando.'}
          </p>
          <div className="mt-4 flex justify-center gap-2">
            {stale ? (
              <button className="btn-primary" onClick={() => location.reload()}>
                Recargar
              </button>
            ) : (
              <button className="btn-primary" onClick={() => this.setState({ error: null })}>
                Probar de nuevo
              </button>
            )}
            <button
              className="btn-ghost"
              onClick={() => {
                location.hash = '#/explorar'
                this.setState({ error: null })
              }}
            >
              Ir al mapa
            </button>
          </div>
        </div>
      </div>
    )
  }
}
