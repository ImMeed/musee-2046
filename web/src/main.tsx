import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import './index.css'
import App from './App.tsx'
import { MuseumProvider } from './shared/museum.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <MuseumProvider>
        <App />
      </MuseumProvider>
    </BrowserRouter>
  </StrictMode>,
)
