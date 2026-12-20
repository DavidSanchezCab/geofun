import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { createMap, getMap, mapReady, onHoverName, setGlobe, setLens, setOceanLayer, setQuakeFeed, setTerrain3d, showSun } from './core'
import { startOceanAmbient, stopAmbient } from '../lib/sound'

/** El mapa de fondo de toda la app: se crea una sola vez y se sincroniza con el estado. */
export function MapView({ hidden }: { hidden: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const lens = useStore((s) => s.lens)
  const globe = useStore((s) => s.globe)
  const terrain3d = useStore((s) => s.terrain3d)
  const oceanLayer = useStore((s) => s.oceanLayer)
  const quakeFeed = useStore((s) => s.quakeFeed)
  const ambient = useStore((s) => s.settings.ambient)
  const setMapReady = useStore((s) => s.setMapReady)
  const [hover, setHover] = useState<{ name: string; x: number; y: number } | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!ref.current) return
    try {
      createMap(ref.current)
      void mapReady().then(() => setMapReady(true))
    } catch {
      setFailed(true)
    }
    onHoverName(setHover)
    return () => onHoverName(null)
  }, [setMapReady])

  useEffect(() => {
    void setLens(lens)
    showSun(lens === 'noche')
  }, [lens])
  useEffect(() => void setGlobe(globe), [globe])
  useEffect(() => void setTerrain3d(terrain3d && (lens === 'fisico' || lens === 'satelite')), [terrain3d, lens])
  useEffect(() => setOceanLayer(oceanLayer), [oceanLayer])
  useEffect(() => setQuakeFeed(quakeFeed), [quakeFeed])
  useEffect(() => {
    if (ambient && lens === 'oceano' && !hidden) startOceanAmbient()
    else stopAmbient()
  }, [ambient, lens, hidden])

  // Cuando vuelve a mostrarse, el mapa necesita recalcular su tamaño.
  useEffect(() => {
    if (!hidden) requestAnimationFrame(() => getMap()?.resize())
  }, [hidden])

  return (
    <div className={`absolute inset-0 transition-opacity duration-500 ${hidden ? 'pointer-events-none opacity-0' : 'opacity-100'}`} aria-hidden={hidden}>
      <div className="stars absolute inset-0" />
      <div ref={ref} className="h-full w-full" />
      {hover && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[140%] rounded-full bg-ink-950/85 px-3 py-1 text-xs font-semibold text-white shadow-lg"
          style={{ left: hover.x, top: hover.y }}
        >
          {hover.name}
        </div>
      )}
      {failed && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center">
          <div className="glass max-w-md rounded-3xl p-6">
            <p className="font-display text-xl">Tu navegador no pudo iniciar el mapa 3D</p>
            <p className="mt-2 text-sm text-slate-300">geofun necesita WebGL2. Probá con Firefox o Chrome actualizados y con la aceleración por hardware activada.</p>
          </div>
        </div>
      )}
    </div>
  )
}
