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
    <section className="flex h-full flex-col gap-4 p-6">
      <h2 className="text-2xl font-semibold">{title}</h2>
      <p className="text-stone-300">Bientôt…</p>
      {children}
      <button
        type="button"
        onClick={onClose}
        className="mt-auto self-start rounded border border-stone-400 px-4 py-2 hover:bg-stone-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
      >
        Fermer
      </button>
    </section>
  )
}
