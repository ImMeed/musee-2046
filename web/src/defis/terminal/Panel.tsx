import { useState } from 'react'
import type { CSSProperties } from 'react'
import { AMBER, ASH, PITCH, css, stops, ticketRows } from './ticket'
import type { Seg } from './ticket'

const SHADE: Record<string, number> = { '▓': 0.75, '▒': 0.5, '░': 0.28 }

/** Block glyphs become exact pixel cells, so the ticket looks the same in any font. */
function cellBackground(seg: Seg): string | null {
  if (!seg.cells || !seg.rgb) return null
  const color = css(seg.rgb)
  if (seg.text === '█') return color
  if (seg.text === '▀') return `linear-gradient(${color} 50%, transparent 50%)`
  if (seg.text === '▄') return `linear-gradient(transparent 50%, ${color} 50%)`
  return seg.text in SHADE ? css(seg.rgb, SHADE[seg.text]) : null
}

function Run({ seg }: { seg: Seg }) {
  const background = cellBackground(seg)
  if (background) {
    return (
      <span className="inline-block h-[1lh] w-[1ch] overflow-hidden align-top text-transparent" style={{ background }}>
        {seg.text}
      </span>
    )
  }
  const style: CSSProperties = { color: seg.rgb ? css(seg.rgb) : undefined, fontWeight: seg.bold ? 700 : undefined }
  return <span style={style}>{seg.text}</span>
}

const rows = ticketRows()

export default function Panel({ onClose }: { onClose: () => void }) {
  const origin = window.location.origin
  const [copied, setCopied] = useState<number | null>(null)
  const [status, setStatus] = useState('')

  async function copy(command: string, index: number) {
    try {
      await navigator.clipboard.writeText(command)
      setCopied(index)
      setStatus('Commande copiée.')
    } catch {
      setCopied(null)
      setStatus('Copie impossible : sélectionnez la commande à la main.')
    }
  }

  return (
    <section aria-labelledby="terminal-title" className="flex h-full max-w-full flex-col gap-5 p-5 text-stone-100">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.25em] text-amber-300 uppercase">curl-moi ça · le musée en texte</p>
          <h2 id="terminal-title" className="mt-2 text-2xl font-semibold">
            Le musée dans votre terminal
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer le terminal"
          className="rounded border border-stone-500 px-3 py-1 focus-visible:outline-2 focus-visible:outline-amber-300"
        >
          ×
        </button>
      </header>

      <p className="text-sm leading-relaxed text-stone-300">
        Pas besoin de navigateur : le musée répond aussi en texte. Voici l’accueil que reçoit votre terminal.
      </p>

      <figure className="space-y-2">
        <div className="overflow-hidden rounded-lg border border-stone-700 bg-[#0c0c0c]" style={{ containerType: 'inline-size' }}>
          <pre
            aria-hidden="true"
            className="mx-auto w-fit p-3 font-mono whitespace-pre text-stone-200"
            style={{ fontSize: 'calc((100cqi - 1.5rem) / 48)', lineHeight: 1.25 }}
          >
            {rows.map((segs, y) => (
              <div key={y}>
                {segs.map((seg, i) => (
                  <Run key={i} seg={seg} />
                ))}
              </div>
            ))}
            {'\n'}
            {PITCH.map((line) => (
              <div key={line}>{`  ${line}`}</div>
            ))}
          </pre>
        </div>
        <figcaption className="text-xs text-stone-400">
          Un billet aller-retour 2026 → 2046 : le «&nbsp;20&nbsp;» reste net, le «&nbsp;46&nbsp;» s’efface déjà.
        </figcaption>
      </figure>

      <ol className="space-y-3" aria-label="Commandes à copier">
        {stops(origin).map(({ note, command }, index) => (
          <li key={command} className="rounded-lg border border-stone-700 bg-stone-950 p-3">
            <p className="font-mono text-xs">
              <span style={{ color: css(AMBER) }}># {String(index).padStart(2, '0')}</span>
              <span style={{ color: css(ASH) }}>{`  ${note}`}</span>
            </p>
            <div className="mt-2 flex items-start gap-3">
              <code className="min-w-0 flex-1 font-mono text-xs font-semibold break-all text-stone-100">{command}</code>
              <button
                type="button"
                onClick={() => void copy(command, index)}
                className="shrink-0 rounded border border-amber-700/70 px-2 py-1 text-xs hover:bg-amber-950 focus-visible:outline-2 focus-visible:outline-amber-300"
              >
                {copied === index ? 'Copié' : 'Copier'}
                <span className="sr-only">{` : ${note}`}</span>
              </button>
            </div>
          </li>
        ))}
      </ol>

      <p role="status" className="sr-only">
        {status}
      </p>
    </section>
  )
}
