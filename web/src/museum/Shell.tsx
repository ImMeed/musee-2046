import type { ReactNode } from 'react'
import { Link } from 'react-router'

export const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber'

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-night text-bone">
      <nav
        aria-label="Navigation du musée"
        className="sticky top-0 z-10 border-b border-night-3 bg-night/90 backdrop-blur-sm"
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-5 py-3 sm:px-8">
          <span aria-hidden="true" className="micro hidden text-memory sm:inline">
            Musée 2046 · Sous-sol
          </span>
          <div className="flex gap-6">
            <Link to="/" className={`nav-link ${focusRing}`}>
              Hall d'entrée
            </Link>
            <Link to="/salles" className={`nav-link ${focusRing}`}>
              Toutes les salles
            </Link>
            <Link to="/credits" className={`nav-link ${focusRing}`}>
              Crédits
            </Link>
          </div>
        </div>
      </nav>
      <main className="mx-auto max-w-6xl px-5 pt-12 pb-24 sm:px-8 sm:pt-20">{children}</main>
    </div>
  )
}

export function Loading({ children }: { children: ReactNode }) {
  return <p className="micro">{children}</p>
}

export function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="status" className="memory-box max-w-2xl p-8">
      <p aria-hidden="true" className="micro mb-4 text-memory">
        Souvenir · Introuvable
      </p>
      <h1 className="headline mb-4 text-4xl sm:text-6xl">{title}</h1>
      <p className="text-bone-dim">{children}</p>
    </div>
  )
}
