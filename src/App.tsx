import { lazy, Suspense, useEffect } from 'react'
import { MapView } from './map/MapView'
import { TopBar } from './components/TopBar'
import { Toast } from './components/Toast'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Welcome } from './components/Welcome'
import { Spinner } from './components/ui'
import { parseHash, useStore } from './store'
import { setSfxEnabled } from './lib/sound'
import { applyTheme, resolveTheme } from './lib/theme'
import { setMapTheme } from './map/core'
import { ExploreView } from './views/explore/ExploreView'

const PlayView = lazy(() => import('./views/play/PlayView'))
const WikiView = lazy(() => import('./views/wiki/WikiView'))
const ProjectionsView = lazy(() => import('./views/projections/ProjectionsView'))

export default function App() {
  const view = useStore((s) => s.view)
  const setRoute = useStore((s) => s.setRoute)
  const sfx = useStore((s) => s.settings.sfx)

  useEffect(() => {
    const sync = () => {
      const { view, param } = parseHash()
      setRoute(view, param)
    }
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [setRoute])

  useEffect(() => setSfxEnabled(sfx), [sfx])

  const themePref = useStore((s) => s.settings.theme)
  useEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: light)')
    const apply = () => {
      const theme = resolveTheme(themePref, system.matches)
      applyTheme(theme)
      void setMapTheme(theme)
    }
    apply()
    system.addEventListener('change', apply)
    return () => system.removeEventListener('change', apply)
  }, [themePref])

  const mapHidden = view === 'wiki' || view === 'proyecciones'

  return (
    <div className="relative h-full w-full overflow-hidden">
      <MapView hidden={mapHidden} />
      <TopBar />
      <ErrorBoundary resetKey={view}>
        <Suspense fallback={<div className="fixed inset-x-0 top-24 z-20 grid place-items-center"><Spinner /></div>}>
          {view === 'explorar' && <ExploreView />}
          {view === 'jugar' && <PlayView />}
          {view === 'wiki' && <WikiView />}
          {view === 'proyecciones' && <ProjectionsView />}
        </Suspense>
      </ErrorBoundary>
      <Welcome />
      <Toast />
    </div>
  )
}
