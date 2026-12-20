import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { DEFAULT_QUAKE_FEED } from './data/geology'
import type { Curiosity } from './lib/curiosities'
import type { ThemePref } from './lib/theme'

export type View = 'explorar' | 'jugar' | 'wiki' | 'proyecciones'
export type Lens = 'geografia' | 'fisico' | 'oceano' | 'satelite' | 'noche' | 'historia' | 'geologia'

export type Panel =
  | { kind: 'country'; id: string; tab?: 'resumen' | 'provincias' | 'historia'; provinceKey?: string }
  | {
      kind: 'feature'
      title: string
      subtitle?: string
      qid?: string // ítem de Wikidata (para saber qué tipo de lugar es)
      wikiTitle?: string
      wikiSearch?: string // si no hay título exacto, se busca en Wikipedia con este texto
      concept?: string // concepto del glosario, si ya se sabe
      lngLat: [number, number]
      depth?: boolean // mostrar altura o profundidad del punto
      facts?: { label: string; icon: string; value: string }[] // datos que ya vienen con el punto (un sismo, un volcán)
      link?: { href: string; label: string } // fuente del dato
    }
  | { kind: 'historic'; name: string; nameEs?: string; year: number; lngLat: [number, number]; modernId?: string; partOf?: string }
  | { kind: 'curiosity'; curiosity: Curiosity }
  | { kind: 'concept'; id: string }

interface Settings {
  sfx: boolean
  ambient: boolean
  theme: ThemePref
}

interface State {
  view: View
  param: string | null // título de la wiki, id de juego, etc.
  lens: Lens
  globe: boolean
  terrain3d: boolean
  oceanLayer: string | null // capa de la NASA prendida en el lente Océano
  quakeFeed: string // período de sismos del lente Geología
  histYear: number
  panel: Panel | null
  settings: Settings
  mapReady: boolean
  toast: { id: number; text: string; tone?: 'info' | 'ok' | 'bad' } | null
  welcome: boolean // la bienvenida de la primera visita todavía no se vio
  closeWelcome: () => void
  setLens: (lens: Lens) => void
  setGlobe: (globe: boolean) => void
  setTerrain3d: (on: boolean) => void
  setOceanLayer: (id: string | null) => void
  setQuakeFeed: (id: string) => void
  setHistYear: (year: number) => void
  openPanel: (panel: Panel | null) => void
  setSettings: (s: Partial<Settings>) => void
  setRoute: (view: View, param: string | null) => void
  setMapReady: (ready: boolean) => void
  showToast: (text: string, tone?: 'info' | 'ok' | 'bad') => void
}

const WELCOME_KEY = 'geofun-bienvenida'

function readFlag(key: string): boolean {
  try {
    return !!localStorage.getItem(key)
  } catch {
    return true // sin localStorage (pruebas, modo privado estricto) no se muestra
  }
}

function writeFlag(key: string) {
  try {
    localStorage.setItem(key, '1')
  } catch {
    // sin localStorage no se recuerda, y no pasa nada
  }
}

export const useStore = create<State>()(
  persist(
    (set) => ({
      view: 'explorar',
      param: null,
      lens: 'geografia',
      globe: true,
      terrain3d: false,
      oceanLayer: 'sst',
      quakeFeed: DEFAULT_QUAKE_FEED,
      histYear: 1500,
      panel: null,
      settings: { sfx: true, ambient: false, theme: 'sistema' },
      mapReady: false,
      toast: null,
      welcome: !readFlag(WELCOME_KEY),
      closeWelcome: () => {
        writeFlag(WELCOME_KEY)
        set({ welcome: false })
      },
      setLens: (lens) => set({ lens }),
      setGlobe: (globe) => set({ globe }),
      setTerrain3d: (terrain3d) => set({ terrain3d }),
      setOceanLayer: (oceanLayer) => set({ oceanLayer }),
      setQuakeFeed: (quakeFeed) => set({ quakeFeed }),
      setHistYear: (histYear) => set({ histYear }),
      // Quien ya abrió un país (por ejemplo, buscándolo mientras cargaba el mundo) no necesita la bienvenida:
      // si no, le saltaba encima del país que estaba mirando.
      openPanel: (panel) => {
        if (panel) writeFlag(WELCOME_KEY)
        set(panel ? { panel, welcome: false } : { panel })
      },
      setSettings: (s) => set((st) => ({ settings: { ...st.settings, ...s } })),
      setRoute: (view, param) => set({ view, param }),
      setMapReady: (mapReady) => set({ mapReady }),
      showToast: (text, tone = 'info') => set({ toast: { id: Date.now(), text, tone } }),
    }),
    {
      name: 'geofun-ajustes',
      partialize: (s) => ({ settings: s.settings, globe: s.globe }),
      // Los ajustes guardados por una versión anterior no traen las opciones nuevas (por ejemplo,
      // el tema): se completan con los valores por defecto en vez de quedar vacías.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<State>
        return { ...current, ...p, settings: { ...current.settings, ...p.settings } }
      },
    },
  ),
)

// ---------------------------------------------------------------------------
// Rutas con hash: #/explorar, #/jugar/donde, #/wiki/Río_Tíber, #/proyecciones

const VIEWS: View[] = ['explorar', 'jugar', 'wiki', 'proyecciones']

export function parseHash(hash = location.hash): { view: View; param: string | null } {
  const [, rawView, ...rest] = hash.replace(/^#/, '').split('/')
  const view = (VIEWS as string[]).includes(rawView) ? (rawView as View) : 'explorar'
  const raw = rest.join('/')
  let decoded = raw
  try {
    decoded = decodeURIComponent(raw)
  } catch {
    // Una dirección escrita a mano con un «%» suelto (#/wiki/100%) no se puede decodificar: se usa tal cual.
  }
  const param = rest.length ? decoded.replace(/_/g, ' ') : null
  return { view, param }
}

export function navigate(view: View, param?: string | null) {
  const p = param ? `/${encodeURIComponent(param.replace(/ /g, '_'))}` : ''
  const next = `#/${view}${p}`
  if (location.hash !== next) location.hash = next
}

// ---------------------------------------------------------------------------
// Récords de juegos (localStorage)

const RECORDS_KEY = 'geofun-records'

export function getRecord(game: string): number {
  try {
    return (JSON.parse(localStorage.getItem(RECORDS_KEY) ?? '{}') as Record<string, number>)[game] ?? 0
  } catch {
    return 0
  }
}

export function saveRecord(game: string, score: number): boolean {
  try {
    const all = JSON.parse(localStorage.getItem(RECORDS_KEY) ?? '{}') as Record<string, number>
    if ((all[game] ?? 0) >= score) return false
    all[game] = score
    localStorage.setItem(RECORDS_KEY, JSON.stringify(all))
    return true
  } catch {
    return false
  }
}
