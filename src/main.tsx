import './lib/install' // first, so Chrome's install event is not missed
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App, Guard } from './App'
import { startLibrary } from './lib/library'
import { startLogbook } from './lib/logbook'
import './index.css'

// Ask the browser not to clear our data when space is low. iOS grants this to Home Screen apps.
navigator.storage?.persist?.().catch(() => {})
startLibrary()
startLogbook()
createRoot(document.getElementById('root')!).render(<StrictMode><Guard><App /></Guard></StrictMode>)
