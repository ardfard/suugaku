import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/fredoka/latin-400.css'
import '@fontsource/fredoka/latin-500.css'
import '@fontsource/fredoka/latin-600.css'
import '@fontsource/fredoka/latin-700.css'
import '@fontsource/andika/latin-400.css'
import '@fontsource/andika/latin-700.css'
import 'katex/dist/katex.min.css'
import './index.css'
import { installSpeechUnlock } from './lib/speech'
import { App } from './App'

installSpeechUnlock()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
