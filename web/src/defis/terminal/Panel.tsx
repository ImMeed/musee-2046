import { useState } from 'react'

const routes = [
  { label: 'Ouvrir le musée', path: '/' },
  { label: 'Voir les salles', path: '/salles' },
  { label: 'Visiter la salle Climat', path: '/salle/climat' },
]

export default function Panel({ onClose }: { onClose: () => void }) {
  const [copied, setCopied] = useState<string | null>(null)
  const origin = window.location.origin

  async function copy(path: string) {
    const command = `curl -sL --max-time 10 ${origin}${path}`
    await navigator.clipboard.writeText(command)
    setCopied(path)
  }

  return (
    <section className="max-w-full space-y-6 p-5 text-stone-100" aria-label="Visite au terminal">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-amber-300">Archive 2046 / accès terminal</p>
          <h2 className="mt-2 text-2xl font-semibold">Le musée dans votre terminal</h2>
        </div>
        <button type="button" onClick={onClose} className="rounded border border-stone-500 px-3 py-1 focus-visible:outline-2 focus-visible:outline-amber-300" aria-label="Fermer le terminal">×</button>
      </div>
      <p className="text-sm leading-relaxed text-stone-300">
        La même collection, accessible avec curl. Copiez une commande et lancez-la dans votre terminal.
      </p>
      <div className="space-y-3">
        {routes.map(({ label, path }) => (
          <div key={path} className="rounded-lg border border-stone-700 bg-stone-950 p-3">
            <p className="mb-2 text-sm text-amber-200">{label}</p>
            <code className="block overflow-x-auto whitespace-nowrap text-xs text-cyan-200">curl -sL --max-time 10 {origin}{path}</code>
            <button type="button" onClick={() => void copy(path)} className="mt-3 rounded border border-cyan-700 px-3 py-1 text-sm hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-amber-300">
              {copied === path ? 'Copié' : 'Copier la commande'}
            </button>
          </div>
        ))}
      </div>
      <pre className="overflow-x-auto rounded-lg border border-violet-700/60 bg-black p-4 text-xs leading-relaxed text-violet-200" aria-label="Aperçu du terminal">{`╭───────────────────────────────────────╮\n│ MUSÉE 2046              SIGNAL / 00:46 │\n├───────────────────────────────────────┤\n│  [ DÉPART ]               [ HORIZON ] │\n│    2026                      2046     │\n│     ◉ ═══════╪═══════════════▶ ◈      │\n│     │       LE FUTUR A ÉTÉ VU. │      │\n│     ╰◀ ·  ·   ·  ◀─────────────╯      │\n│        SOUVENIRS EFFACÉS              │\n╰───────────────────────────────────────╯`}</pre>
    </section>
  )
}
