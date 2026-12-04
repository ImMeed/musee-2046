import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  fetchLatestPlanetReview,
  fetchPlanetReview,
  loadLastPlanetReviewId,
  loadPlanetDecision,
  PLANET_CASE_ID,
  PlanetCheckError,
  submitPlanetDecision,
  verifyPlanetDuplicates,
  type PlanetDecision,
  type PlanetVerdict,
  type RemotePlanetDecision,
} from '../p2p/planetDetective'
import { buildPlanetSnapshot, type PlanetCheck } from '../p2p/planets'
import {
  clearResolvedDuplicates,
  closePlanetDetective,
  getSolarVisitors,
  removeLastSimulatedPlanet,
  replayDuplicatePlanet,
  setResolvedDuplicateIds,
  useSolarState,
  useSolarVisitors,
  type SolarVisitorPlanet,
} from '../shared/solarPresence'

const DEFAULT_ACCEPT_REASON = 'Correction acceptée : doublon de nom de planète exclu.'
const REASON_MAX = 1000

/** Adresse du service Data Detective, lue à l'appel : sans elle, rien ne part du navigateur. */
function detectiveUrl(): string | undefined {
  const value = import.meta.env.VITE_DETECTIVE_URL?.trim()
  return value ? value : undefined
}

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })
const signed = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2, signDisplay: 'exceptZero' })
const clock = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const dateTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'medium' })

const planets = (count: number) => `${number.format(count)} ${Math.abs(count) > 1 ? 'planètes' : 'planète'}`

function formatDate(value: number | string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : dateTime.format(date)
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof PlanetCheckError ? error.message : fallback
}

interface Check {
  readonly verdict: PlanetVerdict
  /** Planètes vues au moment de la vérification : relie chaque fiche à sa session. */
  readonly visitors: readonly SolarVisitorPlanet[]
}

interface Archive {
  readonly loading: boolean
  readonly local: PlanetDecision | null
  readonly verdict?: PlanetVerdict
  readonly decisions?: readonly RemotePlanetDecision[]
  readonly note?: string
}

type Decided = PlanetDecision & { readonly fallbackReason?: string }

function Figures({ comparison }: { comparison: PlanetCheck['comparison'] }) {
  const { initialValue, estimatedCorrectedValue, delta, deltaPercent } = comparison
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p>
        Compteur : {planets(initialValue)} → <span className="font-future text-future">{planets(estimatedCorrectedValue)}</span>
      </p>
      <p className="text-bone-dim">
        Écart : {signed.format(delta)} {Math.abs(delta) > 1 ? 'planètes' : 'planète'}
        {deltaPercent !== null && <> ({signed.format(deltaPercent)}&nbsp;%)</>}
      </p>
    </div>
  )
}

function ProofHash({ hash, local }: { hash: string; local: boolean }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    navigator.clipboard
      ?.writeText(hash)
      .then(() => setCopied(true))
      .catch(() => {})
  }
  return (
    <div className="flex flex-col gap-1">
      <p className="micro">{local ? 'Empreinte locale de l’instantané' : 'Empreinte de preuve (proofHash)'}</p>
      <div className="flex items-start gap-2">
        <code data-testid="proof-hash" className="min-w-0 flex-1 break-all bg-night/70 px-2 py-1 font-mono text-xs text-bone select-all">
          {hash}
        </code>
        <button type="button" onClick={copy} className="btn shrink-0 px-2 py-1">
          {copied ? 'Copié' : 'Copier'}
        </button>
      </div>
    </div>
  )
}

function ArchiveCard({ archive, hasService }: { archive: Archive; hasService: boolean }) {
  const { verdict, local, loading, note } = archive
  if (!loading && !verdict && !local && !(hasService && note)) return null
  const latest = verdict?.latestDecision ?? archive.decisions?.at(-1) ?? null
  return (
    <section aria-labelledby="planet-archive" className="flex flex-col gap-3 border border-night-3 bg-night/50 p-4">
      <h3 id="planet-archive" className="micro text-bone">
        Dernière vérification enregistrée
      </h3>
      {loading && <p className="text-sm text-bone-dim">Lecture de la dernière revue…</p>}
      {verdict && (
        <>
          <p className="text-xs text-bone-dim">
            Revue <span className="font-mono">{verdict.reviewId}</span> · {PLANET_CASE_ID}
          </p>
          <Figures comparison={verdict.comparison} />
          <ProofHash hash={verdict.proofHash} local={false} />
          {latest ? (
            <p className="text-sm">
              Décision du service : <strong>{latest.decision === 'accepted' ? 'correction acceptée' : 'laissé signalé'}</strong> —{' '}
              {latest.reason} <span className="text-bone-dim">({latest.actor}, {formatDate(latest.createdAt)})</span>
            </p>
          ) : (
            <p className="text-sm text-bone-dim">Aucune décision enregistrée sur cette revue.</p>
          )}
        </>
      )}
      {!verdict && local && (
        <>
          <Figures comparison={local.comparison} />
          <ProofHash hash={local.proofHash} local={local.source === 'local'} />
        </>
      )}
      {local && (
        <p className="text-sm">
          Décision {local.persisted === 'service' ? 'enregistrée (copie sur cet appareil)' : 'gardée sur cet appareil'} :{' '}
          <strong>{local.choice === 'accepted' ? 'correction acceptée' : 'laissé signalé'}</strong>
          {local.reason && <> — {local.reason}</>} <span className="text-bone-dim">({local.author}, {formatDate(local.decidedAt)})</span>
        </p>
      )}
      {!loading && !verdict && hasService && note && <p className="text-xs text-bone-dim">{note}</p>}
    </section>
  )
}

function PanelBody() {
  const visitors = useSolarVisitors()
  const { simulatedSessions } = useSolarState()
  const records = useMemo(() => buildPlanetSnapshot(visitors), [visitors])
  const [check, setCheck] = useState<Check | null>(null)
  const [busy, setBusy] = useState<'verify' | 'decide' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [decided, setDecided] = useState<Decided | null>(null)
  const [archive, setArchive] = useState<Archive>(() => ({ loading: detectiveUrl() !== undefined, local: loadPlanetDecision() }))
  const panel = useRef<HTMLElement>(null)
  const alive = useRef(true)
  const reasonId = useId()

  useEffect(() => {
    alive.current = true
    panel.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closePlanetDetective()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      alive.current = false
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  // Après F5 : relire la dernière revue persistée. Sans service configuré, aucune requête.
  useEffect(() => {
    const serviceUrl = detectiveUrl()
    if (!serviceUrl) return
    let cancelled = false
    void (async () => {
      const lastId = loadLastPlanetReviewId()
      let reply = lastId ? await fetchPlanetReview(lastId, { serviceUrl }) : null
      if (!reply || !reply.ok || !reply.found) reply = await fetchLatestPlanetReview({ serviceUrl })
      if (cancelled) return
      const local = loadPlanetDecision()
      if (reply.ok && reply.found) {
        setArchive({ loading: false, local, verdict: reply.verdict, decisions: reply.decisions })
      } else {
        setArchive({ loading: false, local, note: reply.ok ? 'Aucune revue enregistrée sur le service.' : reply.reason })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const verify = async (list: readonly SolarVisitorPlanet[]) => {
    setBusy('verify')
    setError(null)
    setDecided(null)
    try {
      const verdict = await verifyPlanetDuplicates(buildPlanetSnapshot(list), { serviceUrl: detectiveUrl() })
      if (alive.current) setCheck({ verdict, visitors: list })
    } catch (caught) {
      if (alive.current) setError(errorMessage(caught, 'La vérification a échoué.'))
    } finally {
      if (alive.current) setBusy(null)
    }
  }

  const replay = () => {
    if (!replayDuplicatePlanet()) {
      setError('Aucune planète à dupliquer : il faut au moins une planète en orbite.')
      return
    }
    void verify(getSolarVisitors())
  }

  const decide = async (choice: PlanetDecision['choice']) => {
    if (!check) return
    const text = reason.trim() === '' && choice === 'accepted' ? DEFAULT_ACCEPT_REASON : reason
    setBusy('decide')
    setError(null)
    try {
      const result = await submitPlanetDecision(
        check.verdict,
        { choice, reason: text, baseDecisionId: decided?.decisionId ?? check.verdict.latestDecision?.decisionId ?? null },
        { serviceUrl: detectiveUrl() },
      )
      if (!alive.current) return
      setDecided(result)
      setArchive((previous) => ({ ...previous, local: result }))
      if (choice === 'accepted') {
        const sessionOf = new Map(check.visitors.map((visitor) => [visitor.recordId, visitor.sessionId]))
        setResolvedDuplicateIds(check.verdict.faultyRecords.flatMap((faulty) => sessionOf.get(faulty.recordId) ?? []))
      } else {
        clearResolvedDuplicates()
      }
    } catch (caught) {
      if (alive.current) setError(errorMessage(caught, 'La décision n’a pas pu être enregistrée.'))
    } finally {
      if (alive.current) setBusy(null)
    }
  }

  const verdict = check?.verdict
  const stale = check !== null && JSON.stringify(buildPlanetSnapshot(check.visitors)) !== JSON.stringify(records)
  const serviceUrl = detectiveUrl()

  return (
    <aside
      ref={panel}
      role="dialog"
      aria-modal="false"
      aria-labelledby="planet-detective-title"
      tabIndex={-1}
      className="planet-panel glass fixed inset-y-0 right-0 z-30 flex w-full flex-col rounded-none text-bone focus:outline-none sm:w-[460px] sm:rounded-l-xl"
    >
      <header className="flex shrink-0 items-start justify-between gap-4 border-b border-white/10 px-5 py-4">
        <div>
          <p className="micro">Data Detective · {serviceUrl ? 'service configuré' : 'mode local'}</p>
          <h2 id="planet-detective-title" className="font-future mt-1 text-xl tracking-wide">
            Contrôle des planètes
          </h2>
        </div>
        <button type="button" onClick={closePlanetDetective} className="btn shrink-0 px-3 py-1.5">
          Fermer
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-5">
        <section className="flex flex-col gap-2">
          <h3 className="micro text-bone">Règle de comptage</h3>
          <p className="text-sm leading-relaxed">
            Une planète par nom unique : si deux sessions portent le même nom, la plus ancienne est conservée et le doublon est signalé.
          </p>
          <p className="text-xs text-bone-dim">
            Seuls quatre champs quittent l’appareil (fiche, nom de planète, valeur 1, galerie). Les données sources ne sont jamais modifiées.
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <table className="w-full border-collapse text-left text-sm">
            <caption className="micro mb-2 text-left text-bone">Source en direct · {planets(visitors.length)}</caption>
            <thead>
              <tr className="text-xs text-bone-dim">
                <th scope="col" className="py-1 pr-2 font-normal">recordId</th>
                <th scope="col" className="py-1 pr-2 font-normal">planetName</th>
                <th scope="col" className="py-1 font-normal">heure</th>
              </tr>
            </thead>
            <tbody>
              {visitors.length === 0 && (
                <tr>
                  <td colSpan={3} className="py-2 text-bone-dim">
                    Aucune planète en orbite pour l’instant.
                  </td>
                </tr>
              )}
              {visitors.map((visitor, index) => (
                <tr key={visitor.sessionId} className={`border-t border-white/10 ${visitor.duplicate && !visitor.resolved ? 'text-amber' : ''}`}>
                  <td className="py-1.5 pr-2 font-mono text-xs">{records[index]?.recordId}</td>
                  <td className="py-1.5 pr-2">
                    <span className="font-future">{visitor.planetName}</span>
                    {visitor.self && <span className="ml-1 text-xs text-future">(vous)</span>}
                    {visitor.duplicate && <span className="ml-1 text-xs">(doublon)</span>}
                    {visitor.simulated && <span className="ml-1 text-xs text-bone-dim">(simulée)</span>}
                  </td>
                  <td className="py-1.5 font-mono text-xs">{clock.format(new Date(visitor.joinedAt))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => void verify(getSolarVisitors())}>
            Vérifier les planètes
          </button>
          <button type="button" className="btn" disabled={busy !== null} onClick={replay}>
            Rejouer un doublon de planète
          </button>
          {simulatedSessions.length > 0 && (
            <button type="button" className="btn" disabled={busy !== null} onClick={() => removeLastSimulatedPlanet()}>
              Simuler un départ
            </button>
          )}
        </div>

        {busy === 'verify' && (
          <p role="status" className="micro text-future">
            Vérification en cours…
          </p>
        )}
        {error && (
          <p role="alert" className="border border-amber/70 bg-night/60 px-3 py-2 text-sm text-amber">
            {error}
          </p>
        )}

        {verdict && (
          <section aria-label="Preuve" className="flex flex-col gap-3 border border-future/40 bg-night/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="micro text-future">{verdict.sourceDataPreserved && 'Données sources préservées'}</p>
              <p className={`micro ${verdict.source === 'service' ? 'text-future' : 'text-bone'}`}>
                {verdict.source === 'service' ? 'Preuve du Data Detective' : 'Calcul local'}
              </p>
            </div>
            {verdict.fallbackReason && <p className="text-xs text-bone-dim">{verdict.fallbackReason}</p>}
            {verdict.deduplicated && <p className="text-xs text-bone-dim">Instantané déjà connu du service : même preuve.</p>}
            {verdict.summary && <p className="text-sm">{verdict.summary}</p>}
            {stale && <p className="text-xs text-amber">Le ciel a changé depuis cette vérification : relancez-la pour un compte à jour.</p>}
            {verdict.faultyRecords.length === 0 ? (
              <p className="text-sm">Aucun doublon : chaque planète porte un nom unique.</p>
            ) : (
              <ul className="flex flex-col gap-1.5 text-sm" aria-label="Fiches isolées">
                {verdict.faultyRecords.map((faulty) => (
                  <li key={faulty.recordId} className="text-amber">
                    <span className="font-mono text-xs">
                      {faulty.recordId} → doublon de {faulty.duplicateOf}
                    </span>{' '}
                    <span className="font-future">({faulty.planetName})</span>
                    {faulty.reason && <span className="block text-xs text-bone-dim">{faulty.reason}</span>}
                  </li>
                ))}
              </ul>
            )}
            <Figures comparison={verdict.comparison} />
            {verdict.impactExplanation && <p className="text-xs text-bone-dim">{verdict.impactExplanation}</p>}
            <ProofHash hash={verdict.proofHash} local={verdict.source === 'local'} />
          </section>
        )}

        {verdict && verdict.faultyRecords.length > 0 && (
          <section aria-label="Décision" className="flex flex-col gap-2">
            <label htmlFor={reasonId} className="micro text-bone">
              Raison
            </label>
            <textarea
              id={reasonId}
              value={reason}
              maxLength={REASON_MAX}
              rows={3}
              onChange={(event) => setReason(event.target.value)}
              placeholder={DEFAULT_ACCEPT_REASON}
              className="w-full resize-y border border-night-3 bg-night/70 px-3 py-2 text-sm text-bone placeholder:text-bone-dim/60"
            />
            <p className="text-xs text-bone-dim">
              5 à 1000 caractères, obligatoire pour laisser signalé. Vide pour accepter : « {DEFAULT_ACCEPT_REASON} »
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => void decide('accepted')}>
                Accepter la correction
              </button>
              <button type="button" className="btn" disabled={busy !== null} onClick={() => void decide('flagged')}>
                Laisser signalé
              </button>
            </div>
            {decided && (
              <div role="status" className="flex flex-col gap-1 border border-white/15 bg-night/50 p-3 text-sm">
                <p>
                  {decided.choice === 'accepted'
                    ? 'Correction acceptée : le doublon s’estompe dans le ciel.'
                    : 'Anomalie laissée signalée : le doublon reste en alerte.'}
                </p>
                <p className="text-xs text-bone-dim">
                  {decided.persisted === 'service'
                    ? `Enregistrée par le Data Detective (${decided.decisionId}).`
                    : 'Gardée sur cet appareil.'}
                  {decided.fallbackReason && ` ${decided.fallbackReason}`}
                </p>
              </div>
            )}
          </section>
        )}

        <ArchiveCard archive={archive} hasService={serviceUrl !== undefined} />
      </div>
    </aside>
  )
}

/** Panneau latéral du contrôle Data Detective des planètes visiteuses ; le ciel 3D reste visible à côté. */
export default function PlanetDetectivePanel() {
  const { detectiveOpen } = useSolarState()
  return detectiveOpen ? <PanelBody /> : null
}
