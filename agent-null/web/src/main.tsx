import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './standalone.css'

// Standalone preview: the panel docked as the hall's défi drawer, over a space backdrop.
function Standalone() {
  return <div className="g-shell">
    <div className="g-sky" aria-hidden="true" />
    <aside className="g-shell-intro">
      <p className="g-shell-micro">Musée 2046 · Hall · Loge du gardien</p>
      <h1 className="g-shell-title">To IA or<br />not to BE</h1>
      <p className="g-shell-body">Dans le musée, ce panneau s’ouvre depuis la loge du gardien, par-dessus le hall en 3D. Ici, il est seul en scène.</p>
    </aside>
    <div className="g-drawer"><App /></div>
  </div>
}

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><Standalone /></React.StrictMode>)
