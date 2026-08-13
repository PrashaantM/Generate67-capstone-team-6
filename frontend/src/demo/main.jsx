// Alternate entry point used only for the GitHub Pages demo build (see
// ../../index.gh-pages.html and ../../vite.config.gh-pages.js). The regular
// app entry (src/main.jsx) is untouched and still talks to a real backend
// everywhere else (local dev, Docker, production).
import React from 'react'
import ReactDOM from 'react-dom/client'
import '../index.css'
import App from '../App'
import DemoBanner, { BAR_HEIGHT } from './DemoBanner'
import { installDemoApi } from './adapter'

installDemoApi()
document.body.style.paddingTop = `${BAR_HEIGHT}px`

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <DemoBanner />
    <App />
  </React.StrictMode>
)
