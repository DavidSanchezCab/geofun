import { useEffect, useRef, useState } from 'react'
import { navigate, useStore, type View } from '../store'
import { play } from '../lib/sound'
import { clearCache, storageUsage } from '../lib/cache'
import { fitBoundsOf, loadCountries, type CountryFeature } from '../lib/geo'
import { normalize } from '../lib/text'
import type { ThemePref } from '../lib/theme'
import { searchTitles, type SearchHit } from '../lib/wiki'
import { fitBounds, selectCountry } from '../map/core'

const NAV: { id: View; label: string; icon: string }[] = [
  { id: 'explorar', label: 'Explorar', icon: '🧭' },
  { id: 'jugar', label: 'Jugar', icon: '🎮' },
  { id: 'wiki', label: 'Wiki', icon: '📚' },
  { id: 'proyecciones', label: 'Proyecciones', icon: '🗺️' },
]

function Logo() {
  return (
    <button onClick={() => navigate('explorar')} className="group flex items-center gap-2" aria-label="geofun, ir al inicio">
      <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-8 shrink-0 transition group-hover:rotate-12" />
      <span className="hidden font-display text-2xl font-bold tracking-tight md:inline">
        geo<span className="text-gradient">fun</span>
      </span>
    </button>
  )
}

export function TopBar() {
  const view = useStore((s) => s.view)
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-center gap-2 px-2 py-2 md:gap-3 md:px-5 md:py-3">
      <div className="pointer-events-auto glass flex shrink-0 items-center gap-1 rounded-2xl px-2 py-1.5 md:px-3">
        <Logo />
      </div>
      <nav className="pointer-events-auto glass flex items-center gap-1 rounded-2xl p-1" aria-label="Secciones">
        {NAV.map((n) => (
          <button
            key={n.id}
            onClick={() => {
              play('click')
              navigate(n.id)
            }}
            aria-current={view === n.id ? 'page' : undefined}
            className={`flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-sm font-semibold transition md:px-3 ${
              view === n.id ? 'bg-linear-to-r from-mar/30 to-uva/30 text-white shadow-inner' : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <span aria-hidden>{n.icon}</span>
            <span className="hidden sm:inline">{n.label}</span>
          </button>
        ))}
      </nav>
      <div className="pointer-events-auto ml-auto flex items-center gap-2">
        <GlobalSearch />
        <SettingsButton />
      </div>
    </header>
  )
}

type Result = { kind: 'country'; f: CountryFeature } | { kind: 'wiki'; hit: SearchHit }

function GlobalSearch() {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState<Result[]>([])
  const [active, setActive] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const openPanel = useStore((s) => s.openPanel)

  useEffect(() => {
    const text = q.trim()
    if (text.length < 2) {
      setResults([])
      return
    }
    let alive = true
    const t = setTimeout(async () => {
      const idx = await loadCountries().catch(() => null)
      const n = normalize(text)
      // «%%%», «????» o un emoji quedan vacíos al normalizar, y un texto vacío coincide con cualquier país.
      const countries: Result[] = (n ? (idx?.fc.features ?? []) : [])
        .filter((f) => f.properties.alt.some((a) => normalize(a).startsWith(n)) || normalize(f.properties.name).includes(n))
        .slice(0, 4)
        .map((f) => ({ kind: 'country', f }))
      if (alive) setResults(countries)
      const hits = await searchTitles(text, 6)
      if (alive) {
        const names = new Set(countries.map((c) => (c.kind === 'country' ? c.f.properties.name : '')))
        setResults([...countries, ...hits.filter((h) => !names.has(h.title)).map((hit) => ({ kind: 'wiki' as const, hit }))])
        setActive(0)
      }
    }, 220)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [q])

  useEffect(() => {
    const onDoc = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault()
        box.current?.querySelector('input')?.focus()
      }
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [])

  const choose = async (r: Result) => {
    play('open')
    setOpen(false)
    setQ('')
    if (r.kind === 'country') {
      navigate('explorar')
      const idx = await loadCountries()
      openPanel({ kind: 'country', id: r.f.properties.id })
      void selectCountry(r.f.properties.id)
      const b = idx.bounds.get(r.f.properties.id)
      if (b) void fitBounds(fitBoundsOf(b))
    } else {
      navigate('wiki', r.hit.title)
    }
  }

  return (
    <div ref={box} className="relative">
      <div className="glass flex items-center gap-2 rounded-2xl px-3 py-1.5">
        <span aria-hidden className="hidden text-slate-400 sm:inline">🔎</span>
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, results.length - 1))
            else if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0))
            else if (e.key === 'Enter' && results[active]) void choose(results[active])
            else if (e.key === 'Escape') setOpen(false)
          }}
          placeholder="Buscá un país, río, ciudad…"
          aria-label="Buscar"
          className="w-16 bg-transparent text-sm text-white outline-none placeholder:text-slate-500 sm:w-40 lg:w-56"
        />
      </div>
      {open && results.length > 0 && (
        <ul className="glass absolute right-0 mt-2 max-h-[70vh] w-[min(20rem,calc(100vw-1rem))] overflow-y-auto rounded-2xl p-1.5 animate-fade-up" role="listbox">
          {results.map((r, i) => (
            <li key={r.kind === 'country' ? `c-${r.f.properties.id}` : `w-${r.hit.title}`}>
              <button
                onMouseEnter={() => setActive(i)}
                onClick={() => void choose(r)}
                className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left ${i === active ? 'bg-white/10' : ''}`}
              >
                {r.kind === 'country' ? (
                  <>
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-mar/20 text-lg">🗺️</span>
                    <span>
                      <span className="block text-sm font-semibold text-white">{r.f.properties.name}</span>
                      <span className="block text-xs text-slate-400">Ver en el mapa</span>
                    </span>
                  </>
                ) : (
                  <>
                    {r.hit.thumbnail ? (
                      <img src={r.hit.thumbnail} alt="" className="size-9 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-uva/20 text-lg">📚</span>
                    )}
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-white">{r.hit.title}</span>
                      <span className="block truncate text-xs text-slate-400">{r.hit.description ?? 'Wikipedia'}</span>
                    </span>
                  </>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl px-2 py-2 hover:bg-white/5">
      <span>
        <span className="block text-sm font-semibold text-white">{label}</span>
        <span className="block text-xs text-slate-400">{hint}</span>
      </span>
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="mt-1 size-5 accent-mar" />
    </label>
  )
}

const THEMES: { id: ThemePref; label: string; icon: string }[] = [
  { id: 'claro', label: 'Claro', icon: '☀️' },
  { id: 'oscuro', label: 'Oscuro', icon: '🌙' },
  { id: 'sistema', label: 'Sistema', icon: '💻' },
]

function ThemePicker({ value, onChange }: { value: ThemePref; onChange: (v: ThemePref) => void }) {
  return (
    <div className="px-2 py-2">
      <span className="block text-sm font-semibold text-white">Tema</span>
      <span className="block text-xs text-slate-400">"Sistema" sigue lo que tenga elegido tu compu o tu celular.</span>
      <div className="mt-2 flex gap-1 rounded-xl bg-ink-950/50 p-1" role="radiogroup" aria-label="Tema">
        {THEMES.map((t) => (
          <button
            key={t.id}
            role="radio"
            aria-checked={value === t.id}
            onClick={() => {
              play('tick')
              onChange(t.id)
            }}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
              value === t.id ? 'bg-white/15 text-white shadow-inner' : 'text-slate-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            <span aria-hidden>{t.icon}</span>
            {t.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function SettingsButton() {
  const [open, setOpen] = useState(false)
  const settings = useStore((s) => s.settings)
  const setSettings = useStore((s) => s.setSettings)
  const showToast = useStore((s) => s.showToast)
  const [usage, setUsage] = useState<number | null>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (open) void storageUsage().then((u) => setUsage(u?.usedMB ?? null))
  }, [open])
  // Se cierra al tocar afuera o con Escape, como el buscador.
  useEffect(() => {
    if (!open) return
    const onDoc = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={box} className="relative">
      <button
        onClick={() => {
          play('click')
          setOpen((o) => !o)
        }}
        className="glass grid size-10 place-items-center rounded-2xl text-lg hover:bg-white/10"
        aria-label="Ajustes: tema, sonidos y datos guardados"
        title="Ajustes"
        aria-expanded={open}
      >
        {/* Antes mostraba 🔊 y nadie adivinaba que adentro también estaba el tema. */}
        <span aria-hidden>⚙️</span>
      </button>
      {open && (
        <div className="glass absolute right-0 mt-2 w-[min(20rem,calc(100vw-1rem))] rounded-2xl p-3 animate-fade-up">
          <p className="mb-1 px-2 font-display text-lg">Ajustes</p>
          <ThemePicker value={settings.theme} onChange={(theme) => setSettings({ theme })} />
          <Toggle on={settings.sfx} onChange={(v) => setSettings({ sfx: v })} label="Sonidos" hint="Clics, aciertos, errores y vuelos de cámara." />
          <Toggle on={settings.ambient} onChange={(v) => setSettings({ ambient: v })} label="Ambiente de olas" hint="Suena de fondo cuando mirás el océano." />
          <div className="mt-2 rounded-xl bg-white/5 px-3 py-2 text-xs text-slate-300">
            <p>
              Datos guardados en este navegador: <b>{usage === null ? '…' : `${usage.toFixed(1)} MB`}</b>. Se guardan para no volver a pedirlos y se
              renuevan solos cuando vencen.
            </p>
            <button
              className="mt-2 font-semibold text-coral hover:underline"
              onClick={async () => {
                await clearCache()
                setUsage(0)
                showToast('Listo: se borraron los datos guardados.', 'ok')
              }}
            >
              Borrar datos guardados
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
