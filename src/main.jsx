import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

// Self-hosted fonts — Latin subsets only (plus Latin-Ext for Literata & Figtree accented titles)
import '@fontsource/dm-sans/latin-400.css'
import '@fontsource/dm-sans/latin-500.css'
import '@fontsource/dm-sans/latin-600.css'
import '@fontsource/dm-sans/latin-700.css'
import '@fontsource/outfit/latin-600.css'
import '@fontsource/outfit/latin-700.css'
import '@fontsource/outfit/latin-800.css'
import '@fontsource/literata/latin-500.css'
import '@fontsource/literata/latin-600.css'
import '@fontsource/literata/latin-700.css'
import '@fontsource/literata/latin-ext-500.css'
import '@fontsource/literata/latin-ext-600.css'
import '@fontsource/literata/latin-ext-700.css'
import '@fontsource/figtree/latin-400.css'
import '@fontsource/figtree/latin-500.css'
import '@fontsource/figtree/latin-600.css'
import '@fontsource/figtree/latin-700.css'
import '@fontsource/figtree/latin-ext-400.css'
import '@fontsource/figtree/latin-ext-500.css'
import '@fontsource/figtree/latin-ext-600.css'
import '@fontsource/figtree/latin-ext-700.css'
import '@fontsource/caveat/latin-600.css'
import '@fontsource/bricolage-grotesque/latin-600.css'
import '@fontsource/bricolage-grotesque/latin-700.css'
import '@fontsource/bricolage-grotesque/latin-800.css'

import './index.css'
import './styles/diary-themes.css'
import App from './App.jsx'
import DiaryErrorBoundary from './components/ui/DiaryErrorBoundary'
import { installGlobalErrorHandlers } from './lib/errorTelemetry'

installGlobalErrorHandlers()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <DiaryErrorBoundary>
      <App />
    </DiaryErrorBoundary>
  </StrictMode>,
)

if (
  import.meta.env.PROD &&
  'serviceWorker' in navigator &&
  !window.Capacitor?.isNativePlatform?.()
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {})
  })
}
