import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Fuentes servidas con la app y no desde Google Fonts: así cada visita no le pasa la IP a Google.
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/fraunces/opsz.css'
import '@fontsource-variable/fraunces/opsz-italic.css'
import './index.css'
import App from './App'
import { sweepCacheWeekly } from './lib/cache'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

sweepCacheWeekly()
