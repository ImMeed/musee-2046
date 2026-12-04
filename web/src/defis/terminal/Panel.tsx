import { useState } from 'react'
import type { CSSProperties } from 'react'
import { useMuseum } from '../../shared/museum'
import type { RoomId } from '../../shared/types'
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
  const { rooms, exhibits, litRooms, lightRoom } = useMuseum()
  const [copied, setCopied] = useState<number | null>(null)
  const [status, setStatus] = useState('')
  const [lighting, setLighting] = useState<RoomId | null>(null)

  const ordered = [...rooms].sort((a, b) => a.order - b.order)
  const room = ordered.find((r) => r.id === 'climat')?.id ?? ordered[0]?.id ?? 'climat'
  const example = exhibits
    .filter((e) => e.room === room)
    .sort((a, b) => a.year - b.year || a.title.localeCompare(b.title))[0]?.id
  const lit = new Set(litRooms)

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

  async function light(id: RoomId, title: string) {
    setLighting(id)
    try {
      await lightRoom(id)
      setStatus(`Salle ${title} rallumée, pour le site comme pour curl.`)
    } catch {
      setStatus('La salle n’a pas pu être rallumée. Réessayez.')
    } finally {
      setLighting(null)
    }
  }

  return (
    <section aria-labelledby="terminal-title" className="flex h-full max-w-full flex-col gap-6 p-5 text-bone sm:p-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="micro mb-3">curl-moi ça · le musée en texte</p>
          <h2 id="terminal-title" className="headline text-5xl">
            Le terminal
          </h2>
        </div>
        <button type="button" onClick={onClose} className="btn shrink-0 px-3 py-1.5">
          Fermer
        </button>
      </header>

      <p className="text-sm leading-relaxed text-bone-dim">
        Pas besoin de navigateur : le musée répond aussi en texte. Voici l’accueil que reçoit votre terminal.
      </p>

      <figure className="space-y-2">
        <div className="overflow-hidden border border-night-3 bg-[#0c0c0c]" style={{ containerType: 'inline-size' }}>
          <pre
            aria-hidden="true"
            className="mx-auto w-fit p-3 font-mono whitespace-pre text-bone"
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
        <figcaption className="text-xs text-bone-dim">
          Un billet aller-retour 2026 → 2046 : le «&nbsp;20&nbsp;» reste net, le «&nbsp;46&nbsp;» s’efface déjà.
        </figcaption>
      </figure>

      {ordered.length > 0 && (
        <section aria-labelledby="terminal-rooms" className="space-y-3">
          <h3 id="terminal-rooms" className="micro">
            Lumière des salles · la même pour curl et pour le site
          </h3>
          <ul className="space-y-2">
            {ordered.map(({ id, title }) => (
              <li key={id} className="flex items-center justify-between gap-3 border border-night-3 bg-night-2 px-3 py-2">
                <span className="font-mono text-sm">
                  <span aria-hidden="true" style={{ color: css(lit.has(id) ? AMBER : ASH) }}>
                    {lit.has(id) ? '☀ ' : '○ '}
                  </span>
                  {title}
                  <span className="text-bone-dim">{lit.has(id) ? ' · allumée' : ' · éteinte'}</span>
                </span>
                {!lit.has(id) && (
                  <button
                    type="button"
                    onClick={() => void light(id, title)}
                    disabled={lighting !== null}
                    className="btn shrink-0 px-2 py-1 text-xs"
                  >
                    {lighting === id ? 'Allumage…' : 'Rallumer'}
                    <span className="sr-only">{` la salle ${title}`}</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <ol className="space-y-3" aria-label="Commandes à copier">
        {stops(origin, room, example).map(({ note, command }, index) => (
          <li key={command} className="border border-night-3 bg-night-2 p-3">
            <p className="font-mono text-xs">
              <span style={{ color: css(AMBER) }}># {String(index).padStart(2, '0')}</span>
              <span style={{ color: css(ASH) }}>{`  ${note}`}</span>
            </p>
            <div className="mt-2 flex items-start gap-3">
              <code className="min-w-0 flex-1 font-mono text-xs font-semibold break-all text-bone">{command}</code>
              <button type="button" onClick={() => void copy(command, index)} className="btn shrink-0 px-2 py-1 text-xs">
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
