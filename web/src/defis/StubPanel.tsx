import type { ReactNode } from 'react'

export default function StubPanel({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children?: ReactNode
}) {
  return (
    <section className="flex h-full flex-col gap-6 p-6">
      <h2 className="headline text-5xl">{title}</h2>
      <p className="micro text-memory">Bientôt…</p>
      {children}
      <button type="button" onClick={onClose} className="btn mt-auto self-start">
        Fermer
      </button>
    </section>
  )
}
