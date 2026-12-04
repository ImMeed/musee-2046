import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { setGuardMood } from '../../shared/guardMood'
import { useReducedMotion } from '../../story/useMediaQuery'
import { GuardError, interrogate } from './api'
import type { GuardResult, Telemetry, Turn, Verdict } from './api'
import { Icon } from './icons'
import { randomOpening } from './openings'
import Seismograph from './Seismograph'
import { play, unlockAudio } from './sounds'
import type { SoundName } from './sounds'
import { useWitness } from './witness'
import './guard.css'

const AI_AT = 65
const HUMAN_AT = 35
const TOTAL = 7
const MAX_LENGTH = 2000
const SPEAKING_MS = 1500
const SOUND_KEY = 'guard-sound'

/** One sound per round, picked from what the latest answer revealed (most telling first). */
function soundFor(previous: GuardResult | null, r: GuardResult): SoundName | null {
  if (r.done) return r.verdict?.label === 'IA' ? 'alarm' : r.verdict?.label === 'humain' ? 'airhorn' : 'trombone'
  const before = new Set(previous?.signals.map((s) => s.id))
  const fresh = r.signals.filter((s) => !before.has(s.id))
  const premise = fresh.find((s) => s.id === 'premise')
  if (premise) return premise.weight > 0 ? 'boom' : 'ding'
  const rule = fresh.find((s) => s.id === 'constraint')
  if (rule) return rule.weight > 0 ? 'dun' : 'faaah'
  const last = r.scores[r.scores.length - 1]
  return last !== undefined && last >= 0.85 ? 'siren' : null
}
const level = (pct: number) => (pct >= AI_AT ? 'ai' : pct <= HUMAN_AT ? 'human' : 'mid')
const TITLE: Record<Verdict['label'], string> = { IA: 'IA ?', humain: 'Humain ?', indécis: 'Indécis' }
const SIDE: Record<Verdict['label'], string> = { IA: 'ai', humain: 'human', indécis: 'inconclusive' }

/** The guard's visor, as on the statue in the hall: its glow follows the suspicion. */
function Visor({ pct }: { pct: number | null }) {
  return <span className="g-visor" data-mood={pct === null ? 'idle' : level(pct)} aria-hidden="true"><i /></span>
}

/** A 0–100 bar with the two verdict thresholds marked. */
function Meter({ pct }: { pct: number | null }) {
  return (
    <div className="g-meter" role="img" aria-label={pct === null ? 'Indice Sapling : pas encore mesuré' : `Indice Sapling : ${pct} % IA`}>
      <i style={{ width: `${pct ?? 0}%` }} data-level={pct === null ? undefined : level(pct)} />
      <span className="g-tick" style={{ left: `${HUMAN_AT}%` }} />
      <span className="g-tick" style={{ left: `${AI_AT}%` }} />
    </div>
  )
}

export default function Panel({ onClose }: { onClose: () => void }) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [result, setResult] = useState<GuardResult | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [queued, setQueued] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [telemetry, setTelemetry] = useState<Telemetry[]>([])
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem(SOUND_KEY) !== 'off')
  const started = turns.length > 0
  const finished = result?.done === true
  const still = useReducedMotion()
  const witness = useWitness(started && !busy && !finished)
  const log = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const alive = useRef(true)
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const soundRef = useRef(soundOn)
  const lastOpening = useRef<string | null>(null)

  useEffect(() => {
    soundRef.current = soundOn
  }, [soundOn])
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      clearTimeout(idleTimer.current)
      setGuardMood('idle')
    }
  }, [])
  useEffect(() => {
    log.current?.scrollTo?.({ top: log.current.scrollHeight, behavior: still ? 'auto' : 'smooth' })
  }, [turns, busy, still])
  // Ctrl+V caught by the seismograph: record scratch.
  useEffect(() => {
    if (witness.aside?.kind === 'paste' && soundRef.current) play('scratch')
  }, [witness.aside])
  // A fresh question resets the polygraph (not a failed send: the visitor's effort still counts).
  const { reset: resetWitness } = witness
  const askedCount = turns.filter((t) => t.role === 'guard').length
  useEffect(() => {
    if (askedCount > 0) resetWitness()
  }, [askedCount, resetWitness])

  const sfx = (name: SoundName | null) => {
    if (name && soundRef.current) play(name)
  }
  const focusInput = () => setTimeout(() => input.current?.focus(), 0)

  function toggleSound() {
    unlockAudio()
    const next = !soundOn
    setSoundOn(next)
    localStorage.setItem(SOUND_KEY, next ? 'on' : 'off')
    if (next) play('ding')
  }

  function start() {
    unlockAudio()
    const opening = randomOpening(lastOpening.current)
    lastOpening.current = opening
    setTurns([{ role: 'guard', content: opening, question: opening }])
    focusInput()
  }

  async function ask(history: Turn[], prints: Telemetry[]) {
    clearTimeout(idleTimer.current)
    setGuardMood('thinking')
    setBusy(true)
    setError(null)
    try {
      const r = await interrogate(history, prints, setQueued)
      if (!alive.current) return
      sfx(soundFor(result, r))
      setResult(r)
      setTelemetry(prints)
      // Each answer keeps its Sapling score, sent back next time so it is never scored twice.
      let v = 0
      const scored = history.map((t) => (t.role === 'visitor' ? { ...t, ai_score: r.scores[v++] } : t))
      const reply: Turn = r.done
        ? { role: 'guard', content: r.reply, reaction: r.reply }
        : { role: 'guard', content: r.reply, reaction: r.reaction, question: r.question, trap: r.trap }
      setTurns([...scored, reply])
      if (r.done && r.verdict) {
        setGuardMood(`verdict:${r.verdict.label}`)
      } else {
        setGuardMood('speaking')
        idleTimer.current = setTimeout(() => setGuardMood('idle'), SPEAKING_MS)
      }
    } catch (err) {
      if (!alive.current) return
      setGuardMood('idle')
      setError(err instanceof GuardError ? err.message : 'Le gardien ne répond pas.')
    } finally {
      if (alive.current) {
        setBusy(false)
        setQueued(0)
        focusInput()
      }
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const answer = draft.trim()
    if (!answer || busy || finished) return
    unlockAudio()
    const history: Turn[] = [...turns, { role: 'visitor', content: answer }]
    setTurns(history)
    setDraft('')
    void ask(history, [...telemetry, witness.snapshot()])
  }

  function retry() {
    const last = turns[turns.length - 1]
    if (last?.role === 'visitor') void ask(turns, telemetry.length < turns.filter((t) => t.role === 'visitor').length ? [...telemetry, witness.snapshot()] : telemetry)
  }

  function restart() {
    clearTimeout(idleTimer.current)
    setGuardMood('idle')
    sfx('rewind')
    setResult(null)
    setTelemetry([])
    setError(null)
    setDraft('')
    start()
  }

  function quit() {
    setGuardMood('idle')
    onClose()
  }

  function exportSession() {
    const payload = { product: 'Musée 2046 — Le gardien (Agent NULL)', exported_at: new Date().toISOString(), transcript: turns, keyboard: telemetry, result }
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `gardien-dossier-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  const total = result?.total_rounds ?? TOTAL
  const answered = turns.filter((t) => t.role === 'visitor').length
  const pct = result && result.scores.length > 0 ? result.suspicion : null
  const lastIsVisitor = turns[turns.length - 1]?.role === 'visitor'
  const verdict = finished ? result?.verdict : undefined

  return (
    <section className="guard" aria-labelledby="guard-title">
      <header className="g-head">
        <Visor pct={pct} />
        <div className="g-head-text">
          <p className="g-micro">To IA or not to BE</p>
          <h2 id="guard-title" className="g-title">Le gardien</h2>
        </div>
        <div className="g-head-actions">
          <button type="button" className="g-btn g-btn--ghost" onClick={toggleSound} aria-pressed={soundOn} title={soundOn ? 'Couper le son' : 'Activer le son'}>
            <Icon name={soundOn ? 'sound' : 'mute'} /><span>Son</span>
          </button>
          <button type="button" className="g-btn g-btn--ghost" onClick={quit}>
            <Icon name="close" /><span>Quitter</span>
          </button>
        </div>
      </header>

      {!started ? (
        <div className="g-welcome">
          <p className="g-micro">Poste de garde · Dossier NX-2046</p>
          <h3 className="g-display">Le gardien vous soupçonne d’être une IA.</h3>
          <p className="g-body">
            Vous revenez de 2046. Le gardien, Agent NULL, pense que l’IA qui vous y a envoyé se cache parmi les visiteurs.
            Sept questions pour le faire changer d’avis.
          </p>
          <ul className="g-rules">
            <li><b>{TOTAL}</b><span>questions, autant de pièges</span></li>
            <li><b>Sapling</b><span>note chaque réponse : humain ou IA</span></li>
            <li><b>Sismographe</b><span>votre clavier est écouté</span></li>
            <li><b>Sortie</b><span>libre, à tout moment</span></li>
          </ul>
          <button type="button" className="g-btn g-btn--primary" onClick={start}>Commencer l’interrogatoire →</button>
        </div>
      ) : (
        <>
          <div className="g-status">
            <div className="g-score">
              <p className="g-micro">Indice Sapling</p>
              <p className="g-score-num" data-level={pct === null ? undefined : level(pct)}>
                {pct ?? '—'}<span>{pct === null ? '' : '%'}</span>
              </p>
            </div>
            <div className="g-progress">
              <p className="g-micro">{finished ? 'Interrogatoire clos' : `Question ${Math.min(answered + 1, total)} / ${total}`}</p>
              <ol className="g-rail" aria-label={`${answered} réponses sur ${total}`}>
                {Array.from({ length: total }, (_, i) => (
                  <li key={i} data-state={i < answered ? 'done' : i === answered && !finished ? 'now' : 'todo'} />
                ))}
              </ol>
              {result?.tactic && !finished && <p className="g-trap"><span className="g-micro">Piège</span> {result.tactic}</p>}
            </div>
            <Meter pct={pct} />
            <div className="g-meter-labels"><span>Humain</span><span>{HUMAN_AT} · {AI_AT}</span><span>IA</span></div>
          </div>

          <div className="g-log" ref={log} role="log" aria-live="polite" aria-label="Conversation avec le gardien">
            {turns.map((t, i) => {
              const s = t.ai_score === undefined ? null : Math.round(t.ai_score * 100)
              return (
                <article key={i} className={`g-msg g-msg--${t.role}`}>
                  <p className="g-micro">
                    {t.role === 'guard' ? 'Le gardien' : 'Vous'}
                    {s !== null && <span className="g-chip" data-level={level(s)}>Sapling {s} %</span>}
                  </p>
                  {t.role === 'guard' && (t.reaction || t.question) ? (
                    <>
                      {t.reaction && <p className="g-reaction">{t.reaction}</p>}
                      {t.question && <p className="g-question">{t.question}</p>}
                    </>
                  ) : (
                    <p className="g-text">{t.content}</p>
                  )}
                </article>
              )
            })}
            {busy && (
              <p className="g-typing" role="status">
                <i /><i /><i />
                {queued ? `Le guichet est bondé, le gardien fait la queue (${queued}/2)…` : 'Le gardien réfléchit…'}
              </p>
            )}
          </div>

          {verdict && result && (
            <section className="g-verdict" data-verdict={SIDE[verdict.label]} aria-labelledby="guard-verdict-title">
              <p className="g-micro">Rapport final · confidentiel</p>
              <h3 id="guard-verdict-title" className="g-verdict-title">
                <span className="g-sr">Verdict du gardien : {verdict.label}. </span>
                <span aria-hidden="true">{TITLE[verdict.label]}</span>
              </h3>
              {result.punchline && <blockquote className="g-punchline">« {result.punchline} »</blockquote>}
              {verdict.reasons.map((reason) => <p key={reason} className="g-body">{reason}</p>)}
              <div className="g-final">
                <p className="g-micro">Sapling · moyenne de {result.scores.length} réponses, pondérée par leur longueur · confiance {verdict.confidence} %</p>
                <div className="g-final-row"><Meter pct={result.suspicion} /><b data-level={level(result.suspicion)}>{result.suspicion} %</b></div>
              </div>
              {(result.against.length > 0 || result.in_favour.length > 0) && (
                <div className="g-facts">
                  <p className="g-micro">Le gardien a aussi vu · hors score</p>
                  <ul>
                    {result.against.slice(0, 3).map((s) => <li key={s.id} data-side="ai"><b>+{s.weight}</b><span>{s.label}<small>{s.detail}</small></span></li>)}
                    {result.in_favour.slice(0, 3).map((s) => <li key={s.id} data-side="human"><b>{s.weight}</b><span>{s.label}<small>{s.detail}</small></span></li>)}
                  </ul>
                </div>
              )}
              <p className="g-note"><span className="g-micro">Mon doute · </span>{verdict.doubt}</p>
              <div className="g-actions">
                <button type="button" className="g-btn" onClick={exportSession}><Icon name="download" /> Exporter le dossier</button>
                <button type="button" className="g-btn g-btn--primary" onClick={restart}><Icon name="restart" /> Recommencer</button>
              </div>
            </section>
          )}

          {!finished && (
            <form className="g-compose" onSubmit={submit}>
              <Seismograph tremors={witness.tremors} live={witness.live} aside={witness.aside} />
              <label className="g-sr" htmlFor="guard-input">Votre réponse ({answered}/{total} réponses données)</label>
              <div className="g-input">
                <textarea
                  id="guard-input"
                  ref={input}
                  value={draft}
                  rows={2}
                  maxLength={MAX_LENGTH}
                  disabled={busy}
                  placeholder="Convainquez-le…"
                  onChange={(e) => {
                    witness.onChange(e, draft)
                    setDraft(e.target.value)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      e.currentTarget.form?.requestSubmit()
                    }
                  }}
                />
                <button type="submit" className="g-send" disabled={busy || !draft.trim()} aria-label="Envoyer">
                  <Icon name="send" size={16} />
                </button>
              </div>
              <p className="g-hint"><span>Entrée : envoyer · Maj+Entrée : nouvelle ligne</span><span>{draft.length}/{MAX_LENGTH}</span></p>
            </form>
          )}

          {!finished && result && result.signals.length > 0 && (
            <details className="g-details">
              <summary><span className="g-micro">Observations du gardien · hors score</span><span className="g-count">{result.signals.length}</span></summary>
              <ul>
                {result.signals.map((s) => (
                  <li key={s.id} data-side={s.weight > 0 ? 'ai' : 'human'}><b>{s.weight > 0 ? '+' : ''}{s.weight}</b><span>{s.label}<small>{s.detail}</small></span></li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}

      {error && (
        <div className="g-error" role="alert">
          <Icon name="alert" size={15} />
          <span>{error}</span>
          {lastIsVisitor && <button type="button" className="g-btn g-btn--ghost" onClick={retry} disabled={busy}>Réessayer</button>}
        </div>
      )}

      {(!started || finished) && (
        <footer className="g-foot"><span>Session éphémère · rien n’est conservé</span><span>Un jeu de déduction, pas une preuve</span></footer>
      )}
    </section>
  )
}
