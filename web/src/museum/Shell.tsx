import type { ReactNode } from 'react'
import { Link } from 'react-router'

export const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300'

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto min-h-screen max-w-3xl px-5 py-8">
      <nav aria-label="Navigation du musée" className="mb-8 flex gap-4 text-sm">
        <Link to="/" className={`underline underline-offset-4 hover:text-amber-300 ${focusRing}`}>
          Hall d'entrée
        </Link>
        <Link to="/salles" className={`underline underline-offset-4 hover:text-amber-300 ${focusRing}`}>
          Toutes les salles
        </Link>
      </nav>
      <main>{children}</main>
    </div>
  )
}

export function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="status" className="rounded border border-dashed border-stone-400 p-6">
      <h1 className="mb-2 text-2xl font-semibold">{title}</h1>
      <p className="text-stone-200">{children}</p>
    </div>
  )
}
