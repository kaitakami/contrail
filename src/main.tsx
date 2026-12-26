import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { setLang } from './lib/i18n.ts'
import { current } from './lib/store.ts'
import { lettering } from './lib/type.ts'
import './style.css'
import './window.css'

// Waits for the language file, so the page never flashes English first, and for the lettering, which numbers are measured in.
await Promise.all([setLang(current().lang).catch(() => setLang('en')), lettering()])
createRoot(document.getElementById('root')!).render(<App />)
