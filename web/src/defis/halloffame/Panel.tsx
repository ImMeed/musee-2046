import { useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useMuseum } from '../../shared/museum'
import type { Vote } from '../../shared/types'
import { dedupeVotes, makeDuplicate, pickReplaySource, rankExhibits } from './ranking'
import type { RankRow } from './ranking'

type Decision = { kind: 'accepted' } | { kind: 'flagged'; reason: string }

interface Replay {
  duplicate: Vote
  before: RankRow[]
  after: RankRow[]
}

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber'
const buttonClass = 'btn'
const subheading = 'micro text-bone'
const timeFormat = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

function RankList({ rows, label }: { rows: RankRow[]; label: string }) {
  return (
    <ol aria-label={label} className="flex flex-col gap-1">
      {rows.map((row) => (
        <li key={row.exhibitId} className="flex justify-between gap-2 border-t border-night-3 pt-1 text-sm first:border-t-0 first:pt-0">
          <span>
            {row.rank}. {row.title}
          </span>
          <span className="shrink-0 font-mono text-amber tabular-nums">
            {row.count} {row.count > 1 ? 'votes' : 'vote'}
          </span>
        </li>
      ))}
    </ol>
  )
}

function ReplayColumn({ title, rows }: { title: string; rows: RankRow[] }) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="border border-night-3 bg-night p-3">
      <h4 id={headingId} className="micro mb-3">
        {title}
      </h4>
      <RankList rows={rows} label={title} />
    </section>
  )
}

export default function Panel({ onClose }: { onClose: () => void }) {
  const { exhibits, votes, castVote } = useMuseum()
  const [injected, setInjected] = useState<Vote[]>([])
  const [replay, setReplay] = useState<Replay | null>(null)
  const [decision, setDecision] = useState<Decision | null>(null)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState(false)
  const reasonRef = useRef<HTMLTextAreaElement>(null)
  const reasonId = useId()
  const errorId = useId()

  const effectiveVotes = [...votes, ...injected]
  const { kept, duplicates } = dedupeVotes(effectiveVotes)
  const duplicateIds = new Set(duplicates.map((vote) => vote.voteId))
  const counted = decision?.kind === 'accepted' ? kept : effectiveVotes
  const ranking = rankExhibits(exhibits, counted)
  const titleOf = (exhibitId: string) => exhibits.find((exhibit) => exhibit.id === exhibitId)?.title ?? exhibitId
  const source = pickReplaySource(exhibits, effectiveVotes)

  function replayDuplicate() {
    if (!source) return
    const duplicate = makeDuplicate(source, `${source.voteId}-doublon-${injected.length + 1}`)
    setReplay({
      duplicate,
      before: rankExhibits(exhibits, effectiveVotes),
      after: rankExhibits(exhibits, [...effectiveVotes, duplicate]),
    })
    setInjected((prev) => [...prev, duplicate])
    setDecision(null)
    setReason('')
    setReasonError(false)
  }

  function flag(event: FormEvent) {
    event.preventDefault()
    const trimmed = reason.trim()
    if (!trimmed) {
      setReasonError(true)
      reasonRef.current?.focus()
      return
    }
    setReasonError(false)
    setDecision({ kind: 'flagged', reason: trimmed })
  }

  return (
    <section aria-labelledby="hof-title" className="flex h-full flex-col gap-8 p-6">
      <header className="flex items-start justify-between gap-4">
        <h2 id="hof-title" className="headline text-5xl">
          Le panthéon
        </h2>
        <button type="button" onClick={onClose} className={`${buttonClass} shrink-0`}>
          Fermer
        </button>
      </header>

      <section aria-labelledby="hof-ranking" className="flex flex-col gap-3">
        <h3 id="hof-ranking" className={subheading}>
          Classement des pièces
        </h3>
        {decision?.kind === 'accepted' && (
          <p className="text-sm text-future">
            Correction appliquée : {duplicates.length} {duplicates.length > 1 ? 'doublons ignorés' : 'doublon ignoré'}.
          </p>
        )}
        {exhibits.length === 0 ? (
          <p className="text-bone-dim">Aucune pièce à classer pour l’instant.</p>
        ) : (
          <ol aria-label="Classement" className="flex flex-col border border-night-3 bg-night">
            {ranking.map((row) => (
              <li key={row.exhibitId} className="flex items-center justify-between gap-3 border-t border-night-3 p-3 first:border-t-0">
                <span className="min-w-0">
                  <span className="mr-2 font-mono text-2xl text-amber tabular-nums [text-shadow:0_0_10px_rgb(255_179_71/0.5)]">
                    {String(row.rank).padStart(2, '0')}
                  </span>{' '}
                  {row.title}
                  <span className="ml-2 font-mono text-xs text-bone-dim tabular-nums">
                    {row.count} {row.count > 1 ? 'votes' : 'vote'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => castVote(row.exhibitId)}
                  aria-label={`Voter pour ${row.title}`}
                  className={`${buttonClass} shrink-0`}
                >
                  Voter
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="hof-count" className="flex flex-col gap-3">
        <h3 id="hof-count" className={subheading}>
          Comment c’est compté
        </h3>
        <p className="text-sm text-bone-dim">
          Règle : un vote par visiteur et par pièce. Deux votes de même <code>peerId</code> et même{' '}
          <code>exhibitId</code> forment un doublon ; seul le plus ancien est conservé.
        </p>
        {effectiveVotes.length === 0 ? (
          <p className="text-bone-dim">Aucun vote pour l’instant. Votez pour une pièce ci-dessus.</p>
        ) : (
          <div tabIndex={0} role="region" aria-label="Votes sources" className={`max-h-64 overflow-auto border border-night-3 bg-night ${focusRing}`}>
            <table className="w-full text-left font-mono text-xs">
              <thead className="sticky top-0 bg-night-2 text-bone-dim uppercase tracking-[0.14em]">
                <tr>
                  <th scope="col" className="px-2 py-1">voteId</th>
                  <th scope="col" className="px-2 py-1">Pièce</th>
                  <th scope="col" className="px-2 py-1">Visiteur</th>
                  <th scope="col" className="px-2 py-1">Heure</th>
                </tr>
              </thead>
              <tbody>
                {effectiveVotes.map((vote, index) => {
                  const isDuplicate = duplicateIds.has(vote.voteId)
                  return (
                    <tr key={`${vote.voteId}-${index}`} className="border-t border-night-3">
                      <td className="px-2 py-1 break-all">
                        {vote.voteId}
                        {isDuplicate && <span className="ml-1 font-semibold text-amber">(doublon)</span>}
                      </td>
                      <td className="px-2 py-1">{titleOf(vote.exhibitId)}</td>
                      <td className="px-2 py-1 break-all">{vote.peerId}</td>
                      <td className="px-2 py-1 tabular-nums">{timeFormat.format(vote.at)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="hof-replay" className="flex flex-col gap-3">
        <h3 id="hof-replay" className={subheading}>
          Et si un vote arrivait deux fois ?
        </h3>
        <p className="text-sm text-bone-dim">
          Simulation locale : copie un vote existant sous un nouveau voteId, sans toucher aux votes des autres.
        </p>
        <button type="button" onClick={replayDuplicate} disabled={!source} className={`${buttonClass} self-start`}>
          Rejouer un doublon
        </button>
        {!source && <p className="text-sm text-bone-dim">Il faut au moins un vote pour rejouer un doublon.</p>}

        {replay && (
          <div className="flex flex-col gap-3" aria-live="polite">
            <p className="text-sm">
              Doublon injecté : <span className="font-mono break-all text-amber">{replay.duplicate.voteId}</span> (copie du vote de{' '}
              {replay.duplicate.peerId} pour « {titleOf(replay.duplicate.exhibitId)} »).
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <ReplayColumn title="Avant" rows={replay.before} />
              <ReplayColumn title="Après" rows={replay.after} />
            </div>
          </div>
        )}

        {replay && decision === null && (
          <form onSubmit={flag} className="flex flex-col gap-3" noValidate>
            <button
              type="button"
              onClick={() => setDecision({ kind: 'accepted' })}
              className={`${buttonClass} self-start`}
            >
              Accepter la correction
            </button>
            <div className="flex flex-col gap-1">
              <label htmlFor={reasonId} className="text-sm text-bone-dim">
                Raison (obligatoire pour laisser signalé)
              </label>
              <textarea
                id={reasonId}
                ref={reasonRef}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                aria-invalid={reasonError}
                aria-describedby={reasonError ? errorId : undefined}
                rows={3}
                className="field"
              />
              {reasonError && (
                <p id={errorId} role="alert" className="text-sm text-amber">
                  Indiquez une raison pour laisser le doublon signalé.
                </p>
              )}
            </div>
            <button type="submit" className={`${buttonClass} self-start`}>
              Laisser signalé
            </button>
          </form>
        )}

        {decision?.kind === 'accepted' && (
          <p role="status">Correction acceptée : les doublons ne sont plus comptés.</p>
        )}
        {decision?.kind === 'flagged' && (
          <div role="status" className="border border-amber bg-night p-3 shadow-[0_0_24px_rgb(255_179_71/0.25)]">
            <p className="font-semibold">Doublon laissé signalé</p>
            <p>
              Raison : <span>{decision.reason}</span>
            </p>
            <p className="mt-1 text-sm text-bone-dim">Le classement ci-dessus compte encore ce doublon.</p>
          </div>
        )}
      </section>
    </section>
  )
}
