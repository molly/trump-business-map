import { render } from 'preact'
// Libre Franklin is the base UI sans-serif (self-hosted, no external font request).
import '@fontsource/libre-franklin/400.css'
import '@fontsource/libre-franklin/500.css'
import '@fontsource/libre-franklin/600.css'
import '@fontsource/libre-franklin/700.css'
// Roboto powers the "[citation needed] project" branding bar.
import '@fontsource/roboto/400.css'
import '@fontsource/roboto/700.css'
// Newsreader serif for the topbar title.
import '@fontsource/newsreader/600.css'
import './index.css'
import { App } from './app.tsx'

render(<App />, document.getElementById('app')!)
