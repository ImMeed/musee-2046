import { useEffect, useState } from 'react'
import { Loading, Shell, focusRing } from './Shell'

interface Credit {
  slot: string
  author: string
  licence: string
  source: string
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''

function parseCredits(input: unknown): Credit[] {
  if (!Array.isArray(input)) return []
  return input.flatMap((raw): Credit[] => {
    if (typeof raw !== 'object' || raw === null) return []
    const { slot, author, licence, source } = raw as Record<string, unknown>
    return isText(slot) && isText(author) && isText(licence) && isText(source)
      ? [{ slot, author, licence, source }]
      : []
  })
}

const isWebUrl = (url: string) => /^https?:\/\//i.test(url)

async function loadCredits(): Promise<Credit[]> {
  try {
    const res = await fetch('/models/manifest.json')
    return res.ok ? parseCredits(await res.json()) : []
  } catch {
    return []
  }
}

export default function CreditsPage() {
  const [credits, setCredits] = useState<Credit[] | null>(null)

  useEffect(() => {
    let live = true
    void loadCredits().then((loaded) => {
      if (live) setCredits(loaded)
    })
    return () => {
      live = false
    }
  }, [])

  return (
    <Shell>
      <p className="micro mb-6">Musée 2046 · Mentions</p>
      <h1 className="headline mb-6 text-6xl sm:text-8xl lg:text-9xl">Crédits</h1>
      <p className="mb-14 max-w-prose text-lg leading-relaxed text-bone-dim">
        Les modèles 3D du hall viennent d'auteurs qui les ont partagés sous licence libre. Merci à eux.
      </p>
      {credits === null ? (
        <Loading>Chargement des crédits…</Loading>
      ) : credits.length === 0 ? (
        <p role="status" className="memory-box max-w-2xl p-8 text-bone-dim">
          Aucun modèle externe.
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {credits.map((c, i) => (
            <li key={`${i}:${c.slot}`} className="card flex flex-col gap-3 p-6">
              <span className="micro text-memory">{c.slot}</span>
              <span className="headline text-3xl">{c.author}</span>
              <span className="tag w-fit text-bone-dim">{c.licence}</span>
              {isWebUrl(c.source) ? (
                <a
                  href={c.source}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`text-link break-all font-mono text-sm ${focusRing}`}
                >
                  {c.source}
                </a>
              ) : (
                <span className="break-all font-mono text-sm text-bone-dim">{c.source}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Shell>
  )
}
