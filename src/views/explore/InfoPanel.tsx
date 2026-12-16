import { useCallback } from 'react'
import { useStore } from '../../store'
import { SidePanel } from '../../components/ui'
import { pulseAt, selectCountry, focusCountry, setData } from '../../map/core'
import { CountryPanel } from './CountryPanel'
import { FeaturePanel } from './FeaturePanel'
import { HistoricPanel } from './HistoricPanel'
import { CuriosityPanel } from './CuriosityPanel'
import { ConceptDetail } from '../wiki/ConceptDetail'

const ACCENT: Record<string, string> = {
  country: '#38bdf8',
  feature: '#f59e0b',
  historic: '#fb7185',
  curiosity: '#fbbf24',
  concept: '#a78bfa',
}

export function InfoPanel() {
  const panel = useStore((s) => s.panel)
  const openPanel = useStore((s) => s.openPanel)
  const close = useCallback(() => {
    openPanel(null)
    void selectCountry(null)
    void focusCountry(null)
    void pulseAt(null)
    setData('admin1', null)
    setData('admin1-labels', null)
    setData('admin1-capitals', null)
    setData('admin2', null)
    setData('admin2-labels', null)
    setData('pins', null)
  }, [openPanel])
  if (!panel) return null
  return (
    <SidePanel onClose={close} accent={ACCENT[panel.kind]}>
      {panel.kind === 'country' && <CountryPanel key={panel.id} panel={panel} />}
      {panel.kind === 'feature' && <FeaturePanel key={`${panel.title}-${panel.lngLat.join()}`} panel={panel} />}
      {panel.kind === 'historic' && <HistoricPanel key={`${panel.name}-${panel.year}`} panel={panel} />}
      {panel.kind === 'curiosity' && <CuriosityPanel key={panel.curiosity.key} curiosity={panel.curiosity} />}
      {panel.kind === 'concept' && <ConceptDetail key={panel.id} id={panel.id} compact />}
    </SidePanel>
  )
}
