import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useMuseum } from '../../shared/museum'
import type { Exhibit, Vote } from '../../shared/types'
import { createRankingReview, fetchLatestRankingReview, isDetectiveEnabled, submitReviewDecision } from './api'
import type { DecisionKind, DetectiveFailure, LatestReview, RankingReviewResult, ReviewDecision, ReviewItem } from './api'
import { checkDuplicates, compareCodePoints, dedupeVotes, makeDuplicate, pickReplaySource, rankExhibits } from './ranking'
import type { DuplicatePair, RankRow } from './ranking'

/** Connection to the Data Detective microservice. */
type Link = 'disabled' | 'checking' | 'connected' | 'offline' | 'error'

/** One duplicate check, computed by the microservice (`remote`) or in the browser (`local`). */
interface CheckView {
  mode: 'remote' | 'local' | 'pending'
  duplicate: Vote | null
  votes: Vote[]
  before: RankRow[]
  after: RankRow[]
  faulty: DuplicatePair[]
  initialValue: number
  correctedValue: number
  delta: number
  deltaPercent: number | null
  sourceDataPreserved: boolean
  explanation: string | null
  proofHash: string | null
  reviewId: string | null
}

interface DecisionView {
  key: string
  decisionId: string | null
  kind: DecisionKind
  reason: string
  actor: string | null
  createdAt: string | null
  persisted: boolean
}

const REASON_MIN = 5
const REASON_MAX = 1000
const DEFAULT_ACCEPT_REASON = 'Correction acceptée : doublon de vote exclu selon la règle un vote par visiteur et par pièce.'
const COLLAPSED_ROWS = 5

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber'
const buttonClass = 'btn'
const subheading = 'micro text-bone'
const timeFormat = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'medium' })

const LINK_LABEL: Record<Link, string> = {
  disabled: 'Mode local',
  checking: 'Microservice Data Detective : connexion…',
  connected: 'Microservice Data Detective : connecté',
  offline: 'Mode local hors ligne : décision non persistée',
  error: 'Microservice Data Detective en erreur : décision non persistée',
}

const LINK_DOT: Record<Link, string> = {
  disabled: 'bg-memory',
  checking: 'bg-bone-dim',
  connected: 'bg-future shadow-[0_0_8px_rgb(94_230_224/0.8)]',
  offline: 'bg-amber',
  error: 'bg-amber',
}

const DECISION_LABEL: Record<DecisionKind, string> = {
  accepted: 'Correction acceptée',
  flagged: 'Doublon laissé signalé',
}

const plural = (count: number, one: string, many: string) => (Math.abs(count) > 1 ? many : one)
const votesLabel = (count: number) => `${count} ${plural(count, 'vote', 'votes')}`
const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '0')
const percentLabel = (value: number | null) =>
  value === null ? '—' : `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toLocaleString('fr-FR')} %`
const shortHash = (hash: string) => `${hash.slice(0, 12)}…`
const formatDate = (iso: string | null) => {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : dateFormat.format(date)
}

function toItems(exhibits: readonly Exhibit[]): ReviewItem[] {
  return exhibits.map(({ id, title }) => ({ id, title })).sort((a, b) => compareCodePoints(a.id, b.id))
}

/** Engine order: `at` ascending, then `voteId` by code point. */
function sortVotes(votes: readonly Vote[]): Vote[] {
  return votes
    .map(({ voteId, exhibitId, peerId, at }) => ({ voteId, exhibitId, peerId, at }))
    .sort((a, b) => a.at - b.at || compareCodePoints(a.voteId, b.voteId))
}

/**
 * Replaces each visitor id with `p1`, `p2`, ... in order of their first vote, so raw
 * visitor hashes or keys never reach the Data Detective. `votes` must already be in
 * engine order; the same set of votes always gets the same labels.
 */
function pseudonymize(votes: readonly Vote[]): Vote[] {
  const labels = new Map<string, string>()
  return votes.map((vote) => {
    let peerId = labels.get(vote.peerId)
    if (peerId === undefined) {
      peerId = `p${labels.size + 1}`
      labels.set(vote.peerId, peerId)
    }
    return { ...vote, peerId }
  })
}

function localView(exhibits: readonly Exhibit[], votes: Vote[], duplicate: Vote | null, mode: CheckView['mode']): CheckView {
  const check = checkDuplicates(exhibits, votes)
  return {
    mode,
    duplicate,
    votes,
    before: check.before,
    after: check.after,
    faulty: check.faulty,
    initialValue: check.initialValue,
    correctedValue: check.correctedValue,
    delta: check.delta,
    deltaPercent: check.deltaPercent,
    sourceDataPreserved: true,
    explanation: null,
    proofHash: null,
    reviewId: null,
  }
}

function remoteView(result: RankingReviewResult, reviewId: string, votes: Vote[], duplicate: Vote | null): CheckView {
  return {
    mode: 'remote',
    duplicate,
    votes,
    before: result.ranking.before,
    after: result.ranking.after,
    faulty: result.anomaly.faultyRecords.map(({ recordId, duplicateOf }) => ({ recordId, duplicateOf })),
    initialValue: result.comparison.initialValue,
    correctedValue: result.comparison.estimatedCorrectedValue,
    delta: result.comparison.delta,
    deltaPercent: result.comparison.deltaPercent,
    sourceDataPreserved: result.sourceDataPreserved,
    explanation: result.comparison.impactExplanation,
    proofHash: result.reproducibility.proofHash,
    reviewId,
  }
}

function fromServer(decision: ReviewDecision): DecisionView {
  return {
    key: decision.decisionId,
    decisionId: decision.decisionId,
    kind: decision.decision,
    reason: decision.reason,
    actor: decision.actor,
    createdAt: decision.createdAt,
    persisted: true,
  }
}

function sameVoteIds(a: readonly Vote[], b: readonly Vote[]): boolean {
  if (a.length !== b.length) return false
  const ids = new Set(a.map((vote) => vote.voteId))
  return b.every((vote) => ids.has(vote.voteId))
}

/* ------------------------------ Components ------------------------------ */

function RankList({ rows, label }: { rows: RankRow[]; label: string }) {
  return (
    <ol aria-label={label} className="flex flex-col gap-1">
      {rows.map((row) => (
        <li key={row.exhibitId} className="flex justify-between gap-2 border-t border-night-3 pt-1 text-sm first:border-t-0 first:pt-0">
          <span className="min-w-0">
            {row.rank}. {row.title}
          </span>
          <span className="shrink-0 font-mono text-amber tabular-nums">{votesLabel(row.count)}</span>
        </li>
      ))}
    </ol>
  )
}

function ReplayColumn({ title, rows }: { title: string; rows: RankRow[] }) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="min-w-0 border border-night-3 bg-night p-3">
      <h4 id={headingId} className="micro mb-3">
        {title}
      </h4>
      <RankList rows={rows} label={title} />
    </section>
  )
}

/** Before/after columns; by default only exhibits with at least one vote (or the first five). */
function RankingComparison({ before, after, beforeTitle, afterTitle }: { before: RankRow[]; after: RankRow[]; beforeTitle: string; afterTitle: string }) {
  const [showAll, setShowAll] = useState(false)
  const voted = new Set([...before, ...after].filter((row) => row.count > 0).map((row) => row.exhibitId))
  const visible = voted.size > 0 ? voted : new Set(before.slice(0, COLLAPSED_ROWS).map((row) => row.exhibitId))
  const hidden = Math.max(before.length, after.length) - visible.size
  const pick = (rows: RankRow[]) => (showAll ? rows : rows.filter((row) => visible.has(row.exhibitId)))
  return (
    <div className="@container flex flex-col gap-2">
      <div className="grid gap-3 @sm:grid-cols-2">
        <ReplayColumn title={beforeTitle} rows={pick(before)} />
        <ReplayColumn title={afterTitle} rows={pick(after)} />
      </div>
      {hidden > 0 && (
        <button type="button" onClick={() => setShowAll((value) => !value)} aria-expanded={showAll} className={`${buttonClass} self-start`}>
          {showAll ? 'Masquer les pièces sans vote' : `Tout afficher (${hidden} ${plural(hidden, 'pièce sans vote', 'pièces sans vote')})`}
        </button>
      )}
    </div>
  )
}

function CopyHash({ hash, label }: { hash: string; label: string }) {
  const [copied, setCopied] = useState(false)
  function copy() {
    navigator.clipboard?.writeText(hash).then(
      () => setCopied(true),
      () => setCopied(false),
    )
  }
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-bone-dim">{label} :</span>
      <code title={hash} className="font-mono text-future">
        {shortHash(hash)}
      </code>
      <button type="button" onClick={copy} className={`${buttonClass} px-2 py-1`} aria-label={`Copier l’empreinte ${hash}`}>
        {copied ? 'Copié' : 'Copier'}
      </button>
    </p>
  )
}

function Figures({ initial, corrected, delta, deltaPercent }: { initial: number; corrected: number; delta: number; deltaPercent: number | null }) {
  return (
    <p className="text-sm">
      Total : <span className="font-mono text-amber tabular-nums">{votesLabel(initial)}</span> →{' '}
      <span className="font-mono text-future tabular-nums">{votesLabel(corrected)}</span>{' '}
      <span className="text-bone-dim">
        (écart <span className="font-mono tabular-nums">{signed(delta)}</span>, {percentLabel(deltaPercent)} par rapport au résultat initial)
      </span>
    </p>
  )
}

function DecisionMeta({ decision, saving }: { decision: DecisionView; saving: boolean }) {
  if (saving && !decision.persisted) return <p className="mt-1 text-xs text-bone-dim">Enregistrement sur le microservice…</p>
  if (!decision.persisted) return <p className="mt-1 text-xs text-bone-dim">Décision locale non persistée.</p>
  return (
    <p className="mt-1 text-xs text-bone-dim">
      Enregistrée par {decision.actor} · {formatDate(decision.createdAt)} · <span className="font-mono break-all">{decision.decisionId}</span>
    </p>
  )
}

function HistoryList({ decisions, label }: { decisions: DecisionView[]; label: string }) {
  return (
    <details className="text-sm">
      <summary className={`cursor-pointer text-bone-dim ${focusRing}`}>
        {label} ({decisions.length})
      </summary>
      <ol className="mt-2 flex flex-col gap-1">
        {decisions.map((item) => (
          <li key={item.key} className="border-t border-night-3 pt-1 first:border-t-0">
            <span className={item.kind === 'accepted' ? 'text-future' : 'text-amber'}>{DECISION_LABEL[item.kind]}</span> —{' '}
            {item.reason}
            <span className="block text-xs text-bone-dim">
              {item.persisted ? `${item.actor} · ${formatDate(item.createdAt)}` : 'Locale, non persistée'}
            </span>
          </li>
        ))}
      </ol>
    </details>
  )
}

function VotesTable({ votes, titleOf, duplicateIds, label }: { votes: Vote[]; titleOf: (id: string) => string; duplicateIds?: ReadonlySet<string>; label: string }) {
  return (
    <div tabIndex={0} role="region" aria-label={label} className={`max-h-64 overflow-auto border border-night-3 bg-night ${focusRing}`}>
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
          {votes.map((vote, index) => (
            <tr key={`${vote.voteId}-${index}`} className="border-t border-night-3">
              <td className="px-2 py-1 break-all">
                {vote.voteId}
                {duplicateIds?.has(vote.voteId) && <span className="ml-1 font-semibold text-amber">(doublon)</span>}
              </td>
              <td className="px-2 py-1">{titleOf(vote.exhibitId)}</td>
              <td className="px-2 py-1 break-all">{vote.peerId}</td>
              <td className="px-2 py-1 tabular-nums">{timeFormat.format(vote.at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ArchivedReview({ archived, stale, titleOf }: { archived: LatestReview; stale: boolean; titleOf: (id: string) => string }) {
  const { review, snapshot, result, latestDecision, decisions } = archived
  const { comparison } = result
  return (
    <section aria-labelledby="hof-archive" className="flex flex-col gap-3 border border-night-3 bg-night-2 p-4">
      <h3 id="hof-archive" className={subheading}>
        Dernière vérification enregistrée
      </h3>
      {latestDecision ? (
        <div className={`border bg-night p-3 ${latestDecision.decision === 'accepted' ? 'border-future' : 'border-amber'}`}>
          <p className={`font-semibold ${latestDecision.decision === 'accepted' ? 'text-future' : 'text-amber'}`}>
            {DECISION_LABEL[latestDecision.decision]}
          </p>
          <p>
            Motif : <span>{latestDecision.reason}</span>
          </p>
          <p className="mt-1 text-xs text-bone-dim">
            Par {latestDecision.actor} · {formatDate(latestDecision.createdAt)}
          </p>
        </div>
      ) : (
        <p className="text-sm text-bone-dim">Vérification enregistrée le {formatDate(review.createdAt)}, sans décision pour l’instant.</p>
      )}
      {stale && (
        <p className="border-l-2 border-amber pl-3 text-sm text-amber">
          Vos votes en direct diffèrent de cet instantané : la décision archivée porte sur une version antérieure du classement.
        </p>
      )}
      <Figures initial={comparison.initialValue} corrected={comparison.estimatedCorrectedValue} delta={comparison.delta} deltaPercent={comparison.deltaPercent} />
      <RankingComparison before={result.ranking.before} after={result.ranking.after} beforeTitle="Initial archivé (avec doublons)" afterTitle="Corrigé archivé (sans doublon)" />
      <CopyHash hash={review.proofHash} label="Empreinte archivée (proofHash)" />
      <details className="text-sm">
        <summary className={`cursor-pointer text-bone-dim ${focusRing}`}>Votes sources de l’instantané ({snapshot.records.length})</summary>
        <div className="mt-2">
          <VotesTable votes={snapshot.records} titleOf={titleOf} label="Votes de l’instantané archivé" />
        </div>
      </details>
      {decisions.length > 1 && <HistoryList decisions={decisions.map(fromServer)} label="Historique archivé des décisions" />}
    </section>
  )
}

/* -------------------------------- Panel -------------------------------- */

export default function Panel({ onClose }: { onClose: () => void }) {
  const { exhibits, votes, castVote } = useMuseum()
  const [enabled] = useState(isDetectiveEnabled)
  const [link, setLink] = useState<Link>(enabled ? 'checking' : 'disabled')
  const [linkMessage, setLinkMessage] = useState<string | null>(null)
  const [archived, setArchived] = useState<LatestReview | null>(null)
  const [injected, setInjected] = useState<Vote[]>([])
  const [check, setCheck] = useState<CheckView | null>(null)
  const [decision, setDecision] = useState<DecisionView | null>(null)
  const [history, setHistory] = useState<DecisionView[]>([])
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [serverError, setServerError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const checkToken = useRef(0)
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
  const showArchive = archived !== null && archived.review.reviewId !== check?.reviewId
  const stale =
    archived !== null &&
    ((check?.proofHash != null && check.proofHash !== archived.review.proofHash) ||
      (effectiveVotes.length > 0 && !sameVoteIds(effectiveVotes, archived.snapshot.records)))

  function applyFailure(failure: DetectiveFailure) {
    if (failure.reason === 'disabled') {
      setLink('disabled')
      setLinkMessage(null)
    } else if (failure.reason === 'offline') {
      setLink('offline')
      setLinkMessage(failure.message)
    } else {
      setLink('error')
      setLinkMessage(`HTTP ${failure.status} ${failure.code} : ${failure.message}`)
    }
  }

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    void fetchLatestRankingReview().then((res) => {
      if (cancelled) return
      if (!res.ok) {
        applyFailure(res)
        return
      }
      setLink('connected')
      setLinkMessage(null)
      if (res.found) {
        setArchived({ review: res.review, snapshot: res.snapshot, result: res.result, latestDecision: res.latestDecision, decisions: res.decisions })
      }
    })
    return () => {
      cancelled = true
    }
  }, [enabled])

  /** Checks a frozen snapshot of the votes: instant local preview, then the microservice's proof. */
  function runCheck(duplicate: Vote | null) {
    if (savingRef.current) return
    const items = toItems(exhibits)
    const records = pseudonymize(sortVotes(duplicate ? [...effectiveVotes, duplicate] : effectiveVotes))
    const remote = enabled && items.length > 0
    const token = ++checkToken.current
    setCheck(localView(exhibits, records, duplicate, remote ? 'pending' : 'local'))
    setDecision(null)
    setHistory([])
    setReason('')
    setReasonError(null)
    setServerError(null)
    if (!remote) return
    void createRankingReview(items, records).then((res) => {
      if (token !== checkToken.current) return
      if (!res.ok) {
        applyFailure(res)
        setCheck((current) => current && { ...current, mode: 'local' })
        return
      }
      setLink('connected')
      setLinkMessage(null)
      setCheck(remoteView(res.result, res.review.reviewId, records, duplicate))
      setHistory(res.decisions.map(fromServer))
      setDecision(res.latestDecision ? fromServer(res.latestDecision) : null)
      setArchived({ review: res.review, snapshot: { items, records }, result: res.result, latestDecision: res.latestDecision, decisions: res.decisions })
    })
  }

  function replayDuplicate() {
    if (!source || savingRef.current) return
    const duplicate = makeDuplicate(source, `${source.voteId}-doublon-${injected.length + 1}`)
    setInjected((prev) => [...prev, duplicate])
    runCheck(duplicate)
  }

  function rejectReason(message: string) {
    setReasonError(message)
    reasonRef.current?.focus()
  }

  function decide(kind: DecisionKind) {
    if (!check || savingRef.current) return
    const trimmed = reason.trim()
    const length = [...trimmed].length
    if (kind === 'flagged' && length === 0) return rejectReason('Indiquez une raison pour laisser le doublon signalé.')
    if (length > 0 && length < REASON_MIN) return rejectReason(`La raison doit contenir au moins ${REASON_MIN} caractères.`)
    if (length > REASON_MAX) return rejectReason(`La raison ne doit pas dépasser ${REASON_MAX} caractères.`)
    const finalReason = trimmed || DEFAULT_ACCEPT_REASON
    const local: DecisionView = {
      key: `local-${Date.now()}-${history.length}`,
      decisionId: null,
      kind,
      reason: finalReason,
      actor: null,
      createdAt: new Date().toISOString(),
      persisted: false,
    }
    setReasonError(null)
    setServerError(null)
    setDecision(local)
    setHistory((prev) => [...prev, local])
    setReason('')
    if (check.mode !== 'remote' || !check.reviewId) return

    const reviewId = check.reviewId
    const baseDecisionId = [...history].reverse().find((item) => item.decisionId)?.decisionId ?? null
    const token = checkToken.current
    savingRef.current = true
    setSaving(true)
    void submitReviewDecision(reviewId, { decision: kind, reason: finalReason, baseDecisionId }).then((res) => {
      savingRef.current = false
      setSaving(false)
      if (token !== checkToken.current) return
      if (!res.ok) {
        applyFailure(res)
        if (res.reason === 'http') setServerError(`Décision non enregistrée par le microservice : ${res.message}`)
        return
      }
      setLink('connected')
      setLinkMessage(null)
      setDecision(fromServer(res.decision))
      setHistory(res.decisions.map(fromServer))
      setArchived((prev) =>
        prev && prev.review.reviewId === reviewId ? { ...prev, latestDecision: res.decision, decisions: res.decisions } : prev,
      )
    })
  }

  function flag(event: FormEvent) {
    event.preventDefault()
    decide('flagged')
  }

  return (
    <section aria-labelledby="hof-title" className="flex h-full flex-col gap-8 p-6">
      <header className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-4">
          <h2 id="hof-title" className="headline text-5xl">
            Le panthéon
          </h2>
          <button type="button" onClick={onClose} className={`${buttonClass} shrink-0`}>
            Fermer
          </button>
        </div>
        <p aria-live="polite" className="micro flex flex-wrap items-center gap-2" title={linkMessage ?? undefined}>
          <span aria-hidden="true" className={`inline-block size-2 shrink-0 rounded-full ${LINK_DOT[link]}`} />
          {LINK_LABEL[link]}
        </p>
        {linkMessage && <p className="text-xs text-bone-dim">{linkMessage}</p>}
      </header>

      {showArchive && archived && <ArchivedReview archived={archived} stale={stale} titleOf={titleOf} />}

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
                  <span className="ml-2 font-mono text-xs text-bone-dim tabular-nums">{votesLabel(row.count)}</span>
                </span>
                <button type="button" onClick={() => castVote(row.exhibitId)} aria-label={`Voter pour ${row.title}`} className={`${buttonClass} shrink-0`}>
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
          Règle : un vote par visiteur et par pièce. Deux votes de même <code>peerId</code> et même <code>exhibitId</code> forment un
          doublon ; seul le plus ancien est conservé (à égalité d’heure, le plus petit <code>voteId</code>).
        </p>
        {effectiveVotes.length === 0 ? (
          <p className="text-bone-dim">Aucun vote pour l’instant. Votez pour une pièce ci-dessus.</p>
        ) : (
          <VotesTable votes={effectiveVotes} titleOf={titleOf} duplicateIds={duplicateIds} label="Votes sources" />
        )}
      </section>

      <section aria-labelledby="hof-replay" className="flex flex-col gap-3">
        <h3 id="hof-replay" className={subheading}>
          Et si un vote arrivait deux fois ?
        </h3>
        <p className="text-sm text-bone-dim">
          Copie un vote existant sous un nouveau voteId, sans toucher aux votes des autres, puis fait vérifier un instantané figé
          du classement par le Data Detective.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={replayDuplicate} disabled={!source || saving} className={buttonClass}>
            Rejouer un doublon
          </button>
          {duplicates.length > 0 && (
            <button type="button" onClick={() => runCheck(null)} disabled={saving} className={buttonClass}>
              Contrôler les doublons détectés
            </button>
          )}
        </div>
        {!source && <p className="text-sm text-bone-dim">Il faut au moins un vote pour rejouer un doublon.</p>}

        {check && (
          <div className="flex flex-col gap-3" aria-live="polite">
            {check.duplicate && (
              <p className="text-sm">
                Doublon injecté : <span className="font-mono break-all text-amber">{check.duplicate.voteId}</span> (copie du vote de{' '}
                {check.duplicate.peerId} pour « {titleOf(check.duplicate.exhibitId)} »).
              </p>
            )}
            <div className="flex flex-col gap-2 border border-night-3 bg-night p-3">
              <p className="flex flex-wrap items-center gap-2">
                {check.sourceDataPreserved && <span className="tag text-future">Données sources préservées</span>}
                <span className="micro">
                  {check.mode === 'remote' ? 'Preuve du Data Detective' : check.mode === 'pending' ? 'Vérification en cours…' : 'Calcul local'}
                </span>
              </p>
              {check.faulty.length === 0 ? (
                <p className="text-sm">Aucun vote en double dans cet instantané.</p>
              ) : (
                <ul aria-label="Votes fautifs" className="flex flex-col gap-1 text-sm">
                  {check.faulty.map((item) => (
                    <li key={item.recordId}>
                      Vote fautif <span className="font-mono break-all text-amber">{item.recordId}</span> → répète{' '}
                      <span className="font-mono break-all">{item.duplicateOf}</span>
                    </li>
                  ))}
                </ul>
              )}
              <Figures initial={check.initialValue} corrected={check.correctedValue} delta={check.delta} deltaPercent={check.deltaPercent} />
              {check.explanation && <p className="text-sm text-bone-dim">{check.explanation}</p>}
              {check.proofHash ? (
                <CopyHash hash={check.proofHash} label="Empreinte (proofHash)" />
              ) : (
                <p className="text-sm text-bone-dim">Empreinte : non calculée en mode local.</p>
              )}
            </div>
            <RankingComparison before={check.before} after={check.after} beforeTitle="Avant (initial avec doublon)" afterTitle="Après (corrigé sans doublon)" />
          </div>
        )}

        {check && (
          <form onSubmit={flag} className="flex flex-col gap-3" noValidate>
            <div className="flex flex-col gap-1">
              <label htmlFor={reasonId} className="text-sm text-bone-dim">
                Raison (obligatoire pour laisser signalé, {REASON_MIN} caractères min.)
              </label>
              <textarea
                id={reasonId}
                ref={reasonRef}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                aria-invalid={reasonError !== null}
                aria-describedby={reasonError ? errorId : undefined}
                maxLength={REASON_MAX}
                rows={3}
                placeholder="Vide pour accepter : motif par défaut « un vote par visiteur et par pièce »."
                className="field"
              />
              {reasonError && (
                <p id={errorId} role="alert" className="text-sm text-amber">
                  {reasonError}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => decide('accepted')} disabled={saving} className={`${buttonClass} btn-primary`}>
                Accepter la correction
              </button>
              <button type="submit" disabled={saving} className={buttonClass}>
                Laisser signalé
              </button>
            </div>
            {serverError && (
              <p role="alert" className="text-sm text-amber">
                {serverError}
              </p>
            )}
          </form>
        )}

        {decision?.kind === 'accepted' && (
          <div role="status" className="border border-future bg-night p-3">
            <p className="font-semibold text-future">Correction acceptée : les doublons ne sont plus comptés.</p>
            <p>
              Raison : <span>{decision.reason}</span>
            </p>
            <DecisionMeta decision={decision} saving={saving} />
          </div>
        )}
        {decision?.kind === 'flagged' && (
          <div role="status" className="border border-amber bg-night p-3 shadow-[0_0_24px_rgb(255_179_71/0.25)]">
            <p className="font-semibold">Doublon laissé signalé</p>
            <p>
              Raison : <span>{decision.reason}</span>
            </p>
            <p className="mt-1 text-sm text-bone-dim">Le classement ci-dessus compte encore ce doublon.</p>
            <DecisionMeta decision={decision} saving={saving} />
          </div>
        )}
        {history.length > 1 && <HistoryList decisions={history} label="Historique des décisions" />}
      </section>
    </section>
  )
}
