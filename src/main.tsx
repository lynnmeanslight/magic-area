import { createRoot } from 'react-dom/client'
import { Buffer } from 'buffer'
import '@fontsource/bangers/latin.css'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/barlow-condensed/latin-800-italic.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow/latin-700.css'
import './style.css'
import { engine } from './game'
import App from './App'
globalThis.Buffer = Buffer
const root = createRoot(document.getElementById('root')!)
fetch('/game.wasm', { cache: 'no-cache' })
  .then((r) => r.arrayBuffer())
  .then((bytes) => root.render(<App game={engine(bytes)} />))
  .catch(() =>
    root.render(
      <p style={{ color: 'white' }}>Battle engine failed to load. Reload the page to retry.</p>,
    ),
  )
