import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  buildSoulSnapshot,
  fetchLatestSoulReview,
  fetchSoulReview,
  hashParticipant,
  isP2PSupported,
  LIMITS,
  loadLastSoulReviewId,
  loadOrCreateIdentity,
  loadSoulDecision,
  openWall,
  SoulCheckError,
  submitSoulDecision,
  verifySouls,
  WallError,
  withReplayedDuplicate,
} from '../../p2p'
import type { Identity, PresenceSession, RemoteSoulDecision, SoulDecision, SoulRecord, SoulVerdict, Wall, WallView } from '../../p2p'
import { useMuseum } from '../../shared/museum'
import type { RoomId } from '../../shared/types'
import {
  buildLocalExport,
  defaultRoomId,
  fingerprint,
  getDetectiveUrl,
  LINK_DOT,
  LINK_LABEL,
  linkStatus,
  percentLabel,
  shortHash,
  signed,
  soulRows,
  soulsLabel,
  storageLabel,
  toSessions,
} from './soulsConfig'

/* --------------------------------- Types --------------------------------- */

type Choice = SoulDecision['choice']

interface DecisionView {
  choice: Choice
  reason: string
  author: string
  at: string
  persisted: 'service' | 'local'
  decisionId: string | null
  fallbackReason: string | null
}

/** One verification: the frozen sessions, their pseudonymous records, then the verdict. */
interface Check {
  sessions: readonly PresenceSession[]
  records: readonly SoulRecord[]
  replayed: boolean
  verdict: SoulVerdict | null
}

/** The last verification kept on the service or on this device, shown after a reload. */
interface Archive {
  comparison: SoulVerdict['comparison']
  proofHash: string
  source: SoulVerdict['source']
  explanation: string | null
  decision: DecisionView | null
}

/* -------------------------------- Helpers -------------------------------- */

const REASON_MIN = 5
const REASON_MAX = 1000
const DEFAULT_ACCEPT_REASON = 'Contrôle accepté.'
const EXPORT_FILE = 'musee-2046-mes-donnees.json'

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber'
const subheading = 'micro text-bone'
const timeFormat = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'medium' })

const formatDate = (iso: string) => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : dateFormat.format(date)
}

const errorText = (error: unknown, fallback: string) =>
  error instanceof SoulCheckError || error instanceof WallError ? error.message : fallback

function fromRemote(decision: RemoteSoulDecision): DecisionView {
  return {
    choice: decision.decision,
    reason: decision.reason,
    author: decision.actor,
    at: decision.createdAt,
    persisted: 'service',
    decisionId: decision.decisionId,
    fallbackReason: null,
  }
}

function fromLocal(decision: SoulDecision & { readonly fallbackReason?: string }): DecisionView {
  return {
    choice: decision.choice,
    reason: decision.reason || DEFAULT_ACCEPT_REASON,
    author: decision.author,
    at: new Date(decision.decidedAt).toISOString(),
    persisted: decision.persisted ?? 'local',
    decisionId: decision.decisionId ?? null,
    fallbackReason: decision.fallbackReason ?? null,
  }
}

function archiveOf(verdict: SoulVerdict, decision: DecisionView | null): Archive {
  return {
    comparison: verdict.comparison,
    proofHash: verdict.proofHash,
    source: verdict.source,
    explanation: verdict.impactExplanation ?? null,
    decision,
  }
}

function localArchive(): Archive | null {
  const saved = loadSoulDecision()
  if (!saved) return null
  return {
    comparison: saved.comparison,
    proofHash: saved.proofHash,
    source: saved.source,
    explanation: null,
    decision: fromLocal(saved),
  }
}

/* ------------------------------ Components ------------------------------- */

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
      <button type="button" onClick={copy} className="btn px-2 py-1" aria-label={`Copier l’empreinte ${hash}`}>
        {copied ? 'Copié' : 'Copier'}
      </button>
    </p>
  )
}

function Figures({ comparison }: { comparison: SoulVerdict['comparison'] }) {
  return (
    <p className="text-sm">
      Compteur : <span className="font-mono text-amber tabular-nums">{soulsLabel(comparison.initialValue)}</span> →{' '}
      <span className="font-mono text-future tabular-nums">{soulsLabel(comparison.estimatedCorrectedValue)}</span>{' '}
      <span className="text-bone-dim">
        (écart <span className="font-mono tabular-nums">{signed(comparison.delta)}</span>, {percentLabel(comparison.deltaPercent)} par rapport au
        compteur initial)
      </span>
    </p>
  )
}

function DecisionCard({ decision }: { decision: DecisionView }) {
  const accepted = decision.choice === 'accepted'
  return (
    <div role="status" className={`border bg-night p-3 ${accepted ? 'border-future' : 'border-amber shadow-[0_0_24px_rgb(255_179_71/0.25)]'}`}>
      <p className={`font-semibold ${accepted ? 'text-future' : ''}`}>
        {accepted ? 'Correction acceptée : chaque âme compte une fois.' : 'Compteur laissé signalé'}
      </p>
      <p>
        Raison : <span>{decision.reason}</span>
      </p>
      <p className="mt-1 text-xs text-bone-dim">
        {decision.persisted === 'service' ? 'Enregistrée sur le Data Detective' : 'Gardée sur cet appareil'} par {decision.author} ·{' '}
        {formatDate(decision.at)}
        {decision.decisionId && (
          <>
            {' '}
            · <span className="font-mono break-all">{decision.decisionId}</span>
          </>
        )}
      </p>
      {decision.fallbackReason && <p className="mt-1 text-xs text-amber">{decision.fallbackReason}</p>}
    </div>
  )
}

function SoulTable({ sessions, records, label }: { sessions: readonly PresenceSession[]; records: readonly SoulRecord[]; label: string }) {
  const rows = soulRows(sessions, records)
  return (
    <div tabIndex={0} role="region" aria-label={label} className={`max-h-64 overflow-auto border border-night-3 bg-night ${focusRing}`}>
      <table className="w-full text-left text-sm">
        <thead className="micro">
          <tr>
            <th scope="col" className="px-2 py-1 font-normal">
              Session
            </th>
            <th scope="col" className="px-2 py-1 font-normal">
              Âme
            </th>
            <th scope="col" className="px-2 py-1 font-normal">
              Heure
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.recordId} className={`border-t border-night-3 ${row.replayed ? 'text-amber' : ''}`}>
              <td className="px-2 py-1 font-mono">
                {row.recordId}
                {row.self && <span className="ml-2 text-future">(vous)</span>}
                {row.replayed && <span className="ml-2">(rejeu)</span>}
              </td>
              <td className="px-2 py-1 font-mono">{row.soul}</td>
              <td className="px-2 py-1 font-mono tabular-nums">{timeFormat.format(row.joinedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/* --------------------------------- Panel --------------------------------- */

export default function Panel({ onClose }: { onClose: () => void }) {
  const { rooms, peers } = useMuseum()
  const [supported] = useState(isP2PSupported)
  const [serviceUrl] = useState(getDetectiveUrl)
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  const [identity, setIdentity] = useState<Identity | null>(null)
  const [identityHash, setIdentityHash] = useState<string | null>(null)
  const [identityError, setIdentityError] = useState<string | null>(null)
  const [exportNote, setExportNote] = useState<string | null>(null)

  // Souls
  const [check, setCheck] = useState<Check | null>(null)
  const [checkError, setCheckError] = useState<string | null>(null)
  const [archive, setArchive] = useState<Archive | null>(localArchive)
  const [serviceNote, setServiceNote] = useState<string | null>(null)
  const [decision, setDecision] = useState<DecisionView | null>(null)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [serverError, setServerError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const checkToken = useRef(0)
  const reasonRef = useRef<HTMLTextAreaElement>(null)

  // Wall
  const [chosenRoom, setChosenRoom] = useState<RoomId | null>(null)
  const [wallView, setWallView] = useState<WallView | null>(null)
  const [wallError, setWallError] = useState<string | null>(null)
  const wallRef = useRef<Wall | null>(null)
  const [author, setAuthor] = useState('')
  const [memoryText, setMemoryText] = useState('')
  const [memoryError, setMemoryError] = useState<string | null>(null)
  const [chatText, setChatText] = useState('')
  const [chatError, setChatError] = useState<string | null>(null)

  const reasonId = useId()
  const reasonErrorId = useId()
  const roomFieldId = useId()
  const authorId = useId()
  const memoryId = useId()
  const chatId = useId()

  const sessions = useMemo(() => toSessions(peers), [peers])
  const liveRecords = useMemo(() => buildSoulSnapshot(sessions), [sessions])
  const sortedRooms = useMemo(() => [...rooms].sort((a, b) => a.order - b.order), [rooms])
  const roomId = chosenRoom ?? defaultRoomId(rooms)
  const view = wallView?.roomId === roomId ? wallView : null
  const status = linkStatus(supported, online, identityError || wallError ? 'offline' : (view?.connection.state ?? null))
  const verdict = check?.verdict ?? null
  const showArchive = archive !== null && archive.proofHash !== verdict?.proofHash

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  // Same persistent key as the museum's presence and votes (IndexedDB).
  useEffect(() => {
    if (!supported) return
    let cancelled = false
    loadOrCreateIdentity()
      .then(async (loaded) => {
        if (cancelled) return
        setIdentity(loaded)
        const hash = await hashParticipant(loaded.publicKey)
        if (!cancelled) setIdentityHash(hash)
      })
      .catch(() => {
        if (!cancelled) setIdentityError('Identité locale indisponible : le mur reste fermé.')
      })
    return () => {
      cancelled = true
    }
  }, [supported])

  useEffect(() => {
    if (!identity) return
    let cancelled = false
    let wall: Wall | null = null
    let stop: (() => void) | null = null
    openWall(roomId, { identity })
      .then((opened) => {
        if (cancelled) {
          void opened.close().catch(() => {})
          return
        }
        wall = opened
        wallRef.current = opened
        setWallError(null)
        stop = opened.subscribe(setWallView)
      })
      .catch((error: unknown) => {
        if (!cancelled) setWallError(errorText(error, 'Le mur de cette salle n’a pas pu s’ouvrir.'))
      })
    return () => {
      cancelled = true
      stop?.()
      if (wallRef.current === wall) wallRef.current = null
      void wall?.close().catch(() => {})
    }
  }, [identity, roomId])

  // F5: bring back my last review (then the museum's latest) from the Data Detective.
  useEffect(() => {
    if (!serviceUrl) return
    let cancelled = false
    const options = { serviceUrl }
    void (async () => {
      const lastId = loadLastSoulReviewId()
      let res = lastId ? await fetchSoulReview(lastId, options) : null
      if (!res || !res.ok || !res.found) res = await fetchLatestSoulReview(options)
      if (cancelled) return
      if (!res.ok) {
        setServiceNote(`Data Detective : ${res.reason}`)
        return
      }
      if (!res.found) return
      const remote = res.verdict.latestDecision ?? res.decisions.at(-1) ?? null
      const mirror = loadSoulDecision()
      const local = mirror && mirror.proofHash === res.verdict.proofHash ? fromLocal(mirror) : null
      setArchive(archiveOf(res.verdict, remote ? fromRemote(remote) : local))
    })().catch(() => {})
    return () => {
      cancelled = true
    }
  }, [serviceUrl])

  /* -------------------------------- Souls -------------------------------- */

  async function runCheck(replay: boolean) {
    if (savingRef.current) return
    const frozen = replay ? withReplayedDuplicate(sessions) : sessions
    const records = buildSoulSnapshot(frozen)
    const token = ++checkToken.current
    setCheck({ sessions: frozen, records, replayed: replay, verdict: null })
    setCheckError(null)
    setDecision(null)
    setReason('')
    setReasonError(null)
    setServerError(null)
    try {
      const result = await verifySouls(records, serviceUrl ? { serviceUrl } : {})
      if (token !== checkToken.current) return
      setCheck((current) => current && { ...current, verdict: result })
      setDecision(result.latestDecision ? fromRemote(result.latestDecision) : null)
    } catch (error) {
      if (token !== checkToken.current) return
      setCheck(null)
      setCheckError(errorText(error, 'La vérification a échoué.'))
    }
  }

  function rejectReason(message: string) {
    setReasonError(message)
    reasonRef.current?.focus()
  }

  async function decide(choice: Choice) {
    if (!verdict || savingRef.current) return
    const trimmed = reason.trim()
    const length = [...trimmed].length
    if (choice === 'flagged' && length === 0) return rejectReason('Indiquez une raison pour laisser le compteur signalé.')
    if (length > 0 && length < REASON_MIN) return rejectReason(`La raison doit contenir au moins ${REASON_MIN} caractères.`)
    if (length > REASON_MAX) return rejectReason(`La raison ne doit pas dépasser ${REASON_MAX} caractères.`)
    setReasonError(null)
    setServerError(null)
    const token = checkToken.current
    savingRef.current = true
    setSaving(true)
    try {
      const baseDecisionId = decision?.persisted === 'service' ? decision.decisionId : null
      const saved = await submitSoulDecision(verdict, { choice, reason: trimmed, baseDecisionId }, serviceUrl ? { serviceUrl } : {})
      if (token !== checkToken.current) return
      const next = fromLocal(saved)
      setDecision(next)
      setReason('')
      setArchive(archiveOf(verdict, next))
    } catch (error) {
      if (token === checkToken.current) setServerError(errorText(error, 'La décision n’a pas pu être enregistrée.'))
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  function flag(event: FormEvent) {
    event.preventDefault()
    void decide('flagged')
  }

  /* --------------------------------- Wall -------------------------------- */

  async function postMemory(event: FormEvent) {
    event.preventDefault()
    const wall = wallRef.current
    if (!wall) return
    const body = memoryText.trim()
    const who = author.trim()
    if (!body) return setMemoryError('Écrivez un souvenir avant de l’épingler.')
    const text = who ? `${who} — ${body}` : body
    if ([...text].length > LIMITS.textChars) return setMemoryError(`Un souvenir tient en ${LIMITS.textChars} caractères, auteur compris.`)
    try {
      await wall.addMemory(text)
      setMemoryText('')
      setMemoryError(null)
    } catch (error) {
      setMemoryError(errorText(error, 'Souvenir non publié.'))
    }
  }

  async function restore(id: string) {
    try {
      await wallRef.current?.restoreMemory(id)
    } catch (error) {
      setMemoryError(errorText(error, 'Ce souvenir n’a pas pu être ravivé.'))
    }
  }

  async function postChat(event: FormEvent) {
    event.preventDefault()
    const wall = wallRef.current
    if (!wall) return
    const text = chatText.trim()
    if (!text) return setChatError('Écrivez un message avant de l’envoyer.')
    if ([...text].length > LIMITS.textChars) return setChatError(`Un message tient en ${LIMITS.textChars} caractères.`)
    try {
      await wall.sendChat(text)
      setChatText('')
      setChatError(null)
    } catch (error) {
      setChatError(errorText(error, 'Message non envoyé.'))
    }
  }

  function exportData() {
    const data = buildLocalExport({
      now: Date.now(),
      roomId,
      view,
      publicKey: identity?.publicKey ?? null,
      identityFingerprint: identityHash ? fingerprint(identityHash) : null,
      soulDecision: loadSoulDecision(),
      lastSoulReviewId: loadLastSoulReviewId(),
    })
    if (typeof URL.createObjectURL !== 'function') {
      setExportNote('Export impossible dans ce navigateur.')
      return
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = EXPORT_FILE
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 0)
    setExportNote(`Export prêt : ${EXPORT_FILE}`)
  }

  const mine = (authorKey: string) => identity !== null && authorKey === identity.publicKey
  const ready = view !== null

  return (
    <section aria-labelledby="visitors-title" className="flex h-full flex-col gap-8 p-6">
      <header className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-4">
          <h2 id="visitors-title" className="headline text-5xl">
            Le mur des visiteurs
          </h2>
          <button type="button" onClick={onClose} className="btn shrink-0">
            Fermer
          </button>
        </div>
        <p aria-live="polite" className="micro flex flex-wrap items-center gap-2">
          <span aria-hidden="true" className={`inline-block size-2 shrink-0 rounded-full ${LINK_DOT[status]}`} />
          {LINK_LABEL[status]}
        </p>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="tag text-bone-dim">{storageLabel(supported ? (view?.connection.persistence ?? 'pending') : null)}</span>
          {identityHash && (
            <span className="text-bone-dim" title="Empreinte de votre clé locale. Seule la clé publique accompagne vos signatures.">
              Identité <span className="font-mono text-future">{fingerprint(identityHash)}</span>
              {identity?.ephemeral && ' (éphémère)'}
            </span>
          )}
          <button type="button" onClick={exportData} className="btn ml-auto px-2 py-1">
            Exporter mes données locales (JSON)
          </button>
        </div>
        {(identityError || exportNote) && <p className="text-xs text-bone-dim">{identityError ?? exportNote}</p>}
      </header>

      {/* ------------------------------ Souls ------------------------------ */}
      <section aria-labelledby="visitors-souls" className="flex flex-col gap-3">
        <h3 id="visitors-souls" className={subheading}>
          Le compteur d’âmes
        </h3>
        <p className="flex items-baseline gap-3">
          <span className="headline text-7xl text-amber tabular-nums [text-shadow:0_0_18px_rgb(255_179_71/0.45)]">{peers.length}</span>
          <span className="text-bone-dim">{peers.length > 1 ? 'âmes dans le hall' : 'âme dans le hall'}</span>
        </p>
        <p className="text-sm text-bone-dim">
          Une âme = un navigateur : deux onglets du même navigateur partagent une identité ; deux navigateurs ou profils comptent pour deux.
          Présence pair-à-pair directe, jamais relayée par notre serveur.
        </p>
        {!supported && (
          <p className="text-sm text-bone-dim">La présence P2P demande HTTPS et un navigateur récent : ici, le compteur reste à zéro.</p>
        )}
        {(check?.sessions.length ?? sessions.length) > 0 && (
          <SoulTable
            sessions={check?.sessions ?? sessions}
            records={check?.records ?? liveRecords}
            label={check ? 'Instantané figé des sessions' : 'Sessions en direct'}
          />
        )}

        <p className="text-sm text-bone-dim">
          {serviceUrl
            ? 'En vérifiant, vous envoyez au Data Detective un instantané figé de 4 champs par session (recordId, âme pseudonyme p1, p2…, value, gallery) : aucune clé, aucun identifiant réseau.'
            : 'Aucun Data Detective configuré : la vérification se fait sur cet appareil, rien n’est envoyé.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void runCheck(false)} disabled={saving} className="btn btn-primary">
            Vérifier ce compteur
          </button>
          <button type="button" onClick={() => void runCheck(true)} disabled={saving || sessions.length === 0} className="btn">
            Rejouer un doublon
          </button>
        </div>
        {sessions.length === 0 && <p className="text-sm text-bone-dim">Il faut au moins une session pour rejouer un doublon.</p>}
        {checkError && (
          <p role="alert" className="text-sm text-amber">
            {checkError}
          </p>
        )}
        {serviceNote && !verdict && <p className="text-xs text-bone-dim">{serviceNote}</p>}

        {check && (
          <div aria-live="polite" className="flex flex-col gap-2 border border-night-3 bg-night p-3">
            {check.replayed && (
              <p className="text-sm">Doublon rejoué sur cet appareil uniquement : une session copiée, jamais diffusée aux autres visiteurs.</p>
            )}
            <p className="flex flex-wrap items-center gap-2">
              {verdict?.sourceDataPreserved && <span className="tag text-future">Données sources préservées</span>}
              <span className="micro">
                {!verdict ? 'Vérification en cours…' : verdict.source === 'service' ? 'Preuve du Data Detective' : 'Calcul local'}
              </span>
            </p>
            {verdict && (
              <>
                {verdict.fallbackReason && <p className="text-sm text-amber">{verdict.fallbackReason}</p>}
                {verdict.deduplicated && <p className="text-xs text-bone-dim">Instantané déjà connu du Data Detective.</p>}
                {verdict.faultyRecords.length === 0 ? (
                  <p className="text-sm">Aucune âme comptée deux fois dans cet instantané.</p>
                ) : (
                  <ul aria-label="Sessions fautives" className="flex flex-col gap-1 text-sm">
                    {verdict.faultyRecords.map((item) => (
                      <li key={item.recordId}>
                        Session <span className="font-mono text-amber">{item.recordId}</span> → répète{' '}
                        <span className="font-mono">{item.duplicateOf}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <Figures comparison={verdict.comparison} />
                {verdict.impactExplanation && <p className="text-sm text-bone-dim">{verdict.impactExplanation}</p>}
                <CopyHash
                  hash={verdict.proofHash}
                  label={verdict.source === 'service' ? 'Empreinte (proofHash)' : 'Empreinte locale de l’instantané'}
                />
              </>
            )}
          </div>
        )}

        {verdict && (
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
                aria-describedby={reasonError ? reasonErrorId : undefined}
                maxLength={REASON_MAX}
                rows={3}
                placeholder="Vide pour accepter : motif par défaut « Contrôle accepté. »"
                className="field"
              />
              {reasonError && (
                <p id={reasonErrorId} role="alert" className="text-sm text-amber">
                  {reasonError}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void decide('accepted')} disabled={saving} className="btn btn-primary">
                Accepter la correction
              </button>
              <button type="submit" disabled={saving} className="btn">
                Laisser signalé
              </button>
            </div>
            {saving && <p className="text-xs text-bone-dim">Enregistrement…</p>}
            {serverError && (
              <p role="alert" className="text-sm text-amber">
                {serverError}
              </p>
            )}
          </form>
        )}
        {decision && <DecisionCard decision={decision} />}

        {showArchive && archive && (
          <section role="region" aria-label="Dernière vérification enregistrée" className="flex flex-col gap-2 border border-night-3 bg-night-2 p-3">
            <h4 className={subheading}>Dernière vérification enregistrée</h4>
            <p className="micro">{archive.source === 'service' ? 'Preuve du Data Detective' : 'Calcul local'}</p>
            <Figures comparison={archive.comparison} />
            {archive.explanation && <p className="text-sm text-bone-dim">{archive.explanation}</p>}
            <CopyHash hash={archive.proofHash} label={archive.source === 'service' ? 'Empreinte (proofHash)' : 'Empreinte locale'} />
            {archive.decision ? <DecisionCard decision={archive.decision} /> : <p className="text-sm text-bone-dim">Aucune décision pour l’instant.</p>}
          </section>
        )}
      </section>

      {/* ------------------------------- Wall ------------------------------ */}
      <section aria-labelledby="visitors-wall" className="flex flex-col gap-3">
        <h3 id="visitors-wall" className={subheading}>
          Le mur des souvenirs et le chat en direct
        </h3>
        <div className="flex flex-col gap-1">
          <label htmlFor={roomFieldId} className="text-sm text-bone-dim">
            Salle
          </label>
          <select id={roomFieldId} value={roomId} onChange={(event) => setChosenRoom(event.target.value as RoomId)} className="field">
            {sortedRooms.length === 0 ? (
              <option value={roomId}>{roomId}</option>
            ) : (
              sortedRooms.map((room) => (
                <option key={room.id} value={room.id}>
                  {room.title}
                </option>
              ))
            )}
          </select>
        </div>
        {!supported ? (
          <p className="text-sm text-bone-dim">Le mur pair-à-pair demande une connexion sécurisée (HTTPS) et un navigateur récent.</p>
        ) : wallError ? (
          <p role="alert" className="text-sm text-amber">
            {wallError}
          </p>
        ) : !view ? (
          <p className="text-sm text-bone-dim">Ouverture du mur…</p>
        ) : (
          <>
            {view.memories.length === 0 ? (
              <p className="text-sm text-bone-dim">Aucun souvenir épinglé dans cette salle.</p>
            ) : (
              <ul aria-label="Souvenirs" className="flex flex-col border border-night-3 bg-night">
                {view.memories.map((memory) => (
                  <li
                    key={memory.id}
                    style={{ opacity: Math.max(0.35, memory.freshness) }}
                    className="flex items-start justify-between gap-3 border-t border-night-3 p-3 first:border-t-0"
                  >
                    <span className="min-w-0">
                      <span className="block break-words">{memory.text}</span>
                      <span className="block text-xs text-bone-dim">
                        Signé · {formatDate(new Date(memory.createdAt).toISOString())}
                        {mine(memory.authorKey) && ' · (vous)'}
                        {memory.faded && <span className="tag ml-2 text-memory">S’efface</span>}
                      </span>
                    </span>
                    {memory.faded && (
                      <button type="button" onClick={() => void restore(memory.id)} className="btn shrink-0 px-2 py-1">
                        Raviver
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={(event) => void postMemory(event)} className="flex flex-col gap-2" noValidate>
              <label htmlFor={authorId} className="text-sm text-bone-dim">
                Auteur (facultatif)
              </label>
              <input id={authorId} value={author} onChange={(event) => setAuthor(event.target.value)} maxLength={40} className="field" />
              <label htmlFor={memoryId} className="text-sm text-bone-dim">
                Souvenir
              </label>
              <textarea
                id={memoryId}
                value={memoryText}
                onChange={(event) => setMemoryText(event.target.value)}
                maxLength={LIMITS.textChars}
                rows={2}
                className="field"
              />
              {memoryError && (
                <p role="alert" className="text-sm text-amber">
                  {memoryError}
                </p>
              )}
              <button type="submit" disabled={!ready} className="btn self-start">
                Épingler le souvenir
              </button>
            </form>

            <ol role="log" aria-label="Chat en direct" className="flex max-h-56 flex-col gap-1 overflow-auto border border-night-3 bg-night p-3 text-sm">
              {view.chat.length === 0 ? (
                <li className="text-bone-dim">Personne n’a encore parlé ici.</li>
              ) : (
                view.chat.map((message) => (
                  <li key={message.id}>
                    <span className="font-mono text-xs text-bone-dim tabular-nums">{timeFormat.format(message.createdAt)}</span>{' '}
                    {mine(message.authorKey) && <span className="text-future">(vous) </span>}
                    <span className="break-words">{message.text}</span>
                  </li>
                ))
              )}
            </ol>
            <form onSubmit={(event) => void postChat(event)} className="flex flex-col gap-2" noValidate>
              <label htmlFor={chatId} className="text-sm text-bone-dim">
                Message
              </label>
              <div className="flex gap-2">
                <input
                  id={chatId}
                  value={chatText}
                  onChange={(event) => setChatText(event.target.value)}
                  maxLength={LIMITS.textChars}
                  className="field"
                />
                <button type="submit" disabled={!ready} className="btn shrink-0">
                  Envoyer
                </button>
              </div>
              {chatError && (
                <p role="alert" className="text-sm text-amber">
                  {chatError}
                </p>
              )}
            </form>
          </>
        )}
      </section>

      {/* ----------------------------- Limits ------------------------------ */}
      <details className="text-sm text-bone-dim">
        <summary className={`cursor-pointer text-bone ${focusRing}`}>Limites honnêtes du pair-à-pair</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
          <li>Aucun compte : une clé est créée dans ce navigateur et signe vos souvenirs, messages et votes.</li>
          <li>Mise en relation par des relais Nostr publics ; ensuite, les navigateurs échangent directement en WebRTC.</li>
          <li>Pas de serveur TURN : certains réseaux d’entreprise bloquent la connexion directe, le mur reste alors local.</li>
          <li>Vos données restent dans IndexedDB sur cet appareil ; l’export JSON vous en donne une copie.</li>
          <li>Modération côté navigateur : textes bornés, signatures vérifiées, débit limité. Rien n’est modéré par un serveur.</li>
          <li>Le compteur d’âmes est vérifiable : le Data Detective ne reçoit que des pseudonymes valables pour un seul instantané.</li>
        </ul>
      </details>
    </section>
  )
}
