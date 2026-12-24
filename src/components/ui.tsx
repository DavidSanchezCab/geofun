import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { play } from '../lib/sound'
import { firstSentences } from '../lib/text'
import { pageUrl, summary, type WikiSummary } from '../lib/wiki'
import { navigate, useStore } from '../store'

/** Carga asíncrona simple con estado de carga y error. `retry` vuelve a pedir lo mismo.
 * Mientras carga lo nuevo conserva lo anterior, para que las barras del mapa (años, sismos) no parpadeen. Un
 * componente que muestra una cosa por vez (un artículo, un país) tiene que llevar `key` con lo que la identifica:
 * si no, se ve lo de la anterior con el nombre de la nueva. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | undefined; loading: boolean; error: string | null; retry: () => void } {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ data: T | undefined; loading: boolean; error: string | null }>({ data: undefined, loading: true, error: null })
  useEffect(() => {
    let alive = true
    setState((s) => ({ data: s.data, loading: true, error: null }))
    fn()
      .then((data) => alive && setState({ data, loading: false, error: null }))
      .catch((e: unknown) => alive && setState({ data: undefined, loading: false, error: e instanceof Error ? e.message : String(e) }))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt])
  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  return { ...state, retry }
}

export function Spinner({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 py-4 text-sm text-slate-400" role="status">
      <span className="relative flex size-5">
        <span className="absolute inset-0 animate-ping rounded-full bg-mar/40" />
        <span className="relative size-5 rounded-full border-2 border-mar border-t-transparent animate-spin" />
      </span>
      {label}
    </div>
  )
}

export function ErrorNote({ text = 'No se pudo cargar. Revisá la conexión y probá de nuevo.' }: { text?: string }) {
  return <p className="rounded-xl bg-coral/10 border border-coral/30 px-3 py-2 text-sm text-coral">{text}</p>
}

/** No se le pudo preguntar a Wikipedia, que no es lo mismo que «no existe». */
export function WikiOffline({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-coral/30 bg-coral/10 px-3 py-2 text-sm text-coral">
      <span>No pude conectarme a Wikipedia. Revisá la conexión y probá de nuevo.</span>
      <button className="btn-ghost" onClick={onRetry}>
        Reintentar
      </button>
    </div>
  )
}

export function SidePanel({ children, onClose, accent = '#38bdf8' }: { children: ReactNode; onClose: () => void; accent?: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <aside
      className="glass pointer-events-auto fixed z-30 flex flex-col overflow-hidden animate-slide-in
        inset-x-2 bottom-2 max-h-[62vh] rounded-3xl
        md:inset-x-auto md:right-4 md:top-20 md:bottom-4 md:max-h-none md:w-[400px]"
    >
      <div className="h-1.5 w-full shrink-0" style={{ background: `linear-gradient(90deg, ${accent}, transparent)` }} />
      <button
        onClick={() => {
          play('click')
          onClose()
        }}
        className="absolute right-3 top-3 z-10 grid size-8 place-items-center rounded-full bg-ink-950/60 text-slate-300 hover:bg-white/15 hover:text-white"
        aria-label="Cerrar panel"
      >
        ✕
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-4">{children}</div>
    </aside>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div className="flex gap-1 rounded-2xl bg-ink-950/50 p-1" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => {
            play('tick')
            onChange(t.id)
          }}
          className={`flex-1 rounded-xl px-2 py-1.5 text-xs font-semibold transition ${
            value === t.id ? 'bg-white/15 text-white shadow' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

export function Fact({ label, children, icon }: { label: string; children: ReactNode; icon?: string }) {
  return (
    <div className="rounded-2xl bg-white/[0.04] border border-white/5 px-3 py-2">
      <div className="text-[11px] uppercase tracking-wide text-slate-400">
        {icon && <span className="mr-1">{icon}</span>}
        {label}
      </div>
      <div className="mt-0.5 text-sm font-semibold text-slate-100">{children}</div>
    </div>
  )
}

/** Resumen de Wikipedia con imagen, para cualquier título. */
export function WikiCard({
  title,
  lang = 'es',
  compact = false,
  showImage = true,
  onLoaded,
}: {
  title: string
  lang?: string
  compact?: boolean
  showImage?: boolean
  onLoaded?: (s: WikiSummary | null) => void
}) {
  const { data, loading, error, retry } = useAsync(() => summary(title, lang), [title, lang])
  useEffect(() => {
    if (!loading) onLoaded?.(data ?? null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, data])
  if (loading) return <Spinner label="Buscando en Wikipedia…" />
  if (error) return <WikiOffline onRetry={retry} />
  if (!data) return <p className="text-sm text-slate-400">No encontré un artículo de Wikipedia para «{title}».</p>
  const img = data.thumbnail?.source
  return (
    <div className="animate-fade-up">
      {showImage && img && (
        <img
          src={img}
          alt=""
          loading="lazy"
          className="mb-3 max-h-56 w-full rounded-2xl object-cover bg-ink-950/50"
        />
      )}
      {data.description && <p className="mb-1 text-xs uppercase tracking-wide text-mar/90">{data.description}</p>}
      <p className="text-sm leading-relaxed text-slate-200">{compact ? firstSentences(data.extract, 320) : data.extract}</p>
      <div className="mt-2 flex flex-wrap gap-3 text-xs">
        {lang === 'es' && (
          <button className="font-semibold text-mar hover:underline" onClick={() => navigate('wiki', data.title)}>
            Leer más en la mini wiki →
          </button>
        )}
        <a className="text-slate-400 hover:text-slate-200 hover:underline" href={pageUrl(data.title, lang)} target="_blank" rel="noreferrer">
          Wikipedia ↗
        </a>
      </div>
    </div>
  )
}

export function SectionTitle({ children, emoji }: { children: ReactNode; emoji?: string }) {
  return (
    <h3 className="mb-2 mt-5 flex items-center gap-2 font-display text-lg font-semibold text-white">
      {emoji && <span aria-hidden>{emoji}</span>}
      {children}
    </h3>
  )
}

/** Tecla de atajo. Con onButton va dentro de un botón de color y toma el color de su texto. */
export function Kbd({ children, onButton = false }: { children: ReactNode; onButton?: boolean }) {
  const tone = onButton ? 'border-sobre-acento/30 bg-sobre-acento/10 text-sobre-acento' : 'border-white/15 bg-white/5 text-slate-300'
  return <kbd className={`solo-teclado rounded-md border px-1.5 py-0.5 font-mono text-[11px] ${tone}`}>{children}</kbd>
}

/** Barra inferior del mapa: centrada, o corrida a la izquierda si el panel lateral está abierto. */
export function BottomDock({ children }: { children: ReactNode }) {
  const panelOpen = useStore((s) => !!s.panel)
  return (
    <div
      className={`pointer-events-auto fixed inset-x-3 bottom-20 z-20 ${
        panelOpen ? 'md:left-[220px] md:right-[436px]' : 'md:inset-x-auto md:left-1/2 md:w-[min(760px,calc(100vw-520px))] md:-translate-x-1/2'
      }`}
    >
      {children}
    </div>
  )
}
