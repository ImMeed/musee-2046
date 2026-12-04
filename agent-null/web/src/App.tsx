import { useEffect, useRef, useState, type FormEvent } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowUp, Download, RotateCcw, ShieldAlert, Volume2, VolumeX, X } from 'lucide-react'
import { interrogate } from './api'
import type { Result, Telemetry, Turn } from './types'
import { useWitness } from './witness'
import Seismograph from './Seismograph'
import { play, unlockAudio, type SoundName } from './sounds'
import './guard.css'

const AI_AT = 65, HUMAN_AT = 35

/** One sound per round, picked from what the latest answer revealed (most telling first). */
function soundFor(previous: Result | null, r: Result): SoundName | null {
  if (r.complete) return r.verdict === 'ai' ? 'alarm' : r.verdict === 'human' ? 'airhorn' : 'trombone'
  const before = new Set(previous?.signals.map(s => s.id))
  const fresh = r.signals.filter(s => !before.has(s.id))
  const premise = fresh.find(s => s.id === 'premise')
  if (premise) return premise.weight > 0 ? 'boom' : 'ding'
  const rule = fresh.find(s => s.id === 'constraint')
  if (rule) return rule.weight > 0 ? 'dun' : 'faaah'
  const last = r.scores[r.scores.length - 1]
  return last !== undefined && last >= 0.85 ? 'siren' : null
}
const level = (pct: number) => pct >= AI_AT ? 'ai' : pct <= HUMAN_AT ? 'human' : 'mid'
const VERDICT = { ai: 'IA ?', human: 'Humain ?', inconclusive: 'Inconclusif' } as const

/** The guard's visor, as in the hall: its glow follows the suspicion. */
function Visor({ pct }: { pct: number | null }) {
  const mood = pct === null ? 'idle' : level(pct)
  return <span className="g-visor" data-mood={mood} aria-hidden="true"><i /></span>
}

/** A 0–100 bar with the two verdict thresholds marked. */
function Meter({ pct }: { pct: number | null }) {
  return <div className="g-meter" role="img" aria-label={pct === null ? 'Indice Sapling : pas encore mesuré' : `Indice Sapling : ${pct} % IA`}>
    <i style={{ width: `${pct ?? 0}%` }} data-level={pct === null ? undefined : level(pct)} />
    <span className="g-tick" style={{ left: `${HUMAN_AT}%` }} />
    <span className="g-tick" style={{ left: `${AI_AT}%` }} />
  </div>
}

export default function App({ onClose }: { onClose?: () => void }) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [result, setResult] = useState<Result | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [queued, setQueued] = useState(0)
  const [error, setError] = useState('')
  const [started, setStarted] = useState(false)
  const [telemetry, setTelemetry] = useState<Telemetry[]>([])
  const log = useRef<HTMLDivElement>(null)
  const lastOpening = useRef<string | null>(null)
  const still = useReducedMotion()
  const listening = started && !busy && !!result && !result.complete
  const witness = useWitness(listening)
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem('null-sound') !== 'off')
  const soundRef = useRef(soundOn)
  soundRef.current = soundOn
  const sfx = (name: SoundName | null) => { if (name && soundRef.current) play(name) }
  function toggleSound() {
    unlockAudio()
    const next = !soundOn; setSoundOn(next); localStorage.setItem('null-sound', next ? 'on' : 'off')
    if (next) play('ding')
  }
  // Ctrl+V caught by the seismograph: record scratch.
  useEffect(() => { if (witness.aside?.kind === 'paste') sfx('scratch') }, [witness.aside]) // eslint-disable-line react-hooks/exhaustive-deps
  const { reset: resetWitness } = witness
  const total = result?.total_rounds || 7
  // A fresh question resets the polygraph (not a failed send: the visitor's effort still counts).
  const round = result?.round
  useEffect(() => { if (started && round !== undefined) resetWitness() }, [started, round, resetWitness])
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight, behavior: still ? 'auto' : 'smooth' }) }, [turns, busy, still])

  async function start() {
    unlockAudio()
    setStarted(true); setBusy(true); setError('')
    try {
      // A random opening; on "Recommencer", draw again if it repeats the previous one (no API cost).
      let r = await interrogate([])
      for (let i = 0; i < 3 && r.question === lastOpening.current; i++) r = await interrogate([])
      lastOpening.current = r.question
      setResult(r); setTurns([{ role: 'guard', content: r.reply, question: r.question }])
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Erreur inconnue'); setStarted(false) }
    finally { setBusy(false) }
  }
  async function submit(e: FormEvent) {
    e.preventDefault(); const answer = draft.trim(); if (!answer || busy || result?.complete) return
    unlockAudio()
    const prints = [...telemetry, witness.snapshot()]
    const next = [...turns, { role: 'visitor' as const, content: answer }]; setTurns(next); setDraft(''); setBusy(true); setError('')
    try {
      const r = await interrogate(turns, answer, prints, setQueued); sfx(soundFor(result, r)); setResult(r); setTelemetry(prints)
      // Each answer keeps its Sapling score, sent back next time so it is never scored twice.
      let v = 0
      const scored = next.map(t => t.role === 'visitor' ? { ...t, ai_score: r.scores[v++] } : t)
      if (r.question) setTurns([...scored, { role: 'guard', content: r.reply, reaction: r.reaction, question: r.question, trap: r.trap }])
      else setTurns(r.reaction ? [...scored, { role: 'guard', content: r.reaction, reaction: r.reaction }] : scored)
    } catch (err) { setTurns(turns); setDraft(answer); setError(err instanceof Error ? err.message : 'Erreur inconnue') }
    finally { setBusy(false); setQueued(0) }
  }
  function restart() { if (started) sfx('rewind'); setStarted(false); setTurns([]); setResult(null); setDraft(''); setError(''); setTelemetry([]) }
  function exportSession() {
    const payload = { product: 'Musée 2046 — Le Gardien (Agent NULL)', exported_at: new Date().toISOString(), transcript: turns, keyboard: telemetry, result }
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a'); link.href = url; link.download = `gardien-dossier-${new Date().toISOString().slice(0, 10)}.json`; link.click(); URL.revokeObjectURL(url)
  }

  const scored = started && result && result.scores.length > 0
  const pct = scored ? result.suspicion : null
  const asked = Math.min((result?.round ?? 0) + 1, total)
  const enter = still ? false : { opacity: 0, y: 6 }

  return <section className="guard" aria-labelledby="guard-title">
    <header className="g-head">
      <Visor pct={pct} />
      <div className="g-head-text">
        <p className="g-micro">To IA or not to BE</p>
        <h2 id="guard-title" className="g-title">Le Gardien</h2>
      </div>
      <div className="g-head-actions">
        <button type="button" className="g-btn g-btn--ghost" onClick={toggleSound} aria-pressed={soundOn}
          aria-label={soundOn ? 'Couper le son' : 'Activer le son'}>{soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />}<span>Son</span></button>
        <button type="button" className="g-btn g-btn--ghost" onClick={onClose ?? restart}
          aria-label={onClose ? 'Fermer le poste de garde' : 'Quitter l’interrogatoire'}><X size={14} /><span>{onClose ? 'Fermer' : 'Quitter'}</span></button>
      </div>
    </header>

    {!started ? <div className="g-welcome">
      <p className="g-micro">Poste de garde · Dossier NX-2046</p>
      <h3 className="g-display">Agent NULL vous soupçonne d’être une IA.</h3>
      <p className="g-body">Vous revenez de 2046. Le gardien pense que l’IA qui vous y a envoyé se cache parmi les visiteurs. Sept questions pour le faire changer d’avis.</p>
      <ul className="g-rules">
        <li><b>7</b><span>questions, autant de pièges</span></li>
        <li><b>Sapling</b><span>note chaque réponse : humain ou IA</span></li>
        <li><b>Sismographe</b><span>votre clavier est écouté</span></li>
        <li><b>Sortie</b><span>libre, à tout moment</span></li>
      </ul>
      <button type="button" className="g-btn g-btn--primary" onClick={start} disabled={busy}>{busy ? 'Ouverture du dossier…' : 'Commencer l’interrogatoire →'}</button>
    </div> : <>
      <div className="g-status">
        <div className="g-score">
          <p className="g-micro">Indice Sapling</p>
          <p className="g-score-num" data-level={pct === null ? undefined : level(pct)}>{pct ?? '—'}<span>{pct === null ? '' : '%'}</span></p>
        </div>
        <div className="g-progress">
          <p className="g-micro">{result?.complete ? 'Interrogatoire clos' : `Question ${asked} / ${total}`}</p>
          <ol className="g-rail" aria-label={`${result?.round ?? 0} réponses sur ${total}`}>
            {Array.from({ length: total }, (_, i) => <li key={i} data-state={i < (result?.round ?? 0) ? 'done' : i === (result?.round ?? 0) && !result?.complete ? 'now' : 'todo'} />)}
          </ol>
          {result?.tactic && !result.complete && <p className="g-trap"><span className="g-micro">Piège</span> {result.tactic}</p>}
        </div>
        <Meter pct={pct} />
        <div className="g-meter-labels"><span>Humain</span><span>{HUMAN_AT} · {AI_AT}</span><span>IA</span></div>
      </div>

      <div className="g-log" ref={log} role="log" aria-live="polite" aria-label="Interrogatoire">
        {turns.map((t, i) => {
          const s = t.ai_score === undefined ? null : Math.round(t.ai_score * 100)
          return <motion.article key={i} initial={enter} animate={{ opacity: 1, y: 0 }} className={`g-msg g-msg--${t.role}`}>
            <p className="g-micro">{t.role === 'guard' ? 'Agent NULL' : 'Vous'}
              {s !== null && <span className="g-chip" data-level={level(s)}>Sapling {s} %</span>}</p>
            {t.role === 'guard' && (t.reaction || t.question)
              ? <>{t.reaction && <p className="g-reaction">{t.reaction}</p>}{t.question && <p className="g-question">{t.question}</p>}</>
              : <p className="g-text">{t.content}</p>}
          </motion.article>
        })}
        {busy && <p className="g-typing"><i /><i /><i />{queued ? `Le guichet est bondé, NULL fait la queue (${queued}/2)…` : 'NULL consulte ses dossiers…'}</p>}
      </div>

      {result?.complete && <section className="g-verdict" data-verdict={result.verdict ?? 'inconclusive'} aria-label="Rapport final">
        <p className="g-micro">Rapport final · confidentiel</p>
        <h3 className="g-verdict-title">{VERDICT[result.verdict ?? 'inconclusive']}</h3>
        {result.punchline && <blockquote className="g-punchline">« {result.punchline} »</blockquote>}
        <p className="g-body">{result.verdict_reasoning}</p>
        <div className="g-final">
          <p className="g-micro">Sapling · moyenne de {result.scores.length} réponses, pondérée par leur longueur</p>
          <div className="g-final-row"><Meter pct={result.suspicion} /><b data-level={level(result.suspicion)}>{result.suspicion} %</b></div>
        </div>
        {(result.against.length > 0 || result.in_favour.length > 0) && <div className="g-facts">
          <p className="g-micro">Le gardien a aussi vu · hors score</p>
          <ul>
            {result.against.slice(0, 3).map(s => <li key={s.id} data-side="ai"><b>+{s.weight}</b><span>{s.label}<small>{s.detail}</small></span></li>)}
            {result.in_favour.slice(0, 3).map(s => <li key={s.id} data-side="human"><b>{s.weight}</b><span>{s.label}<small>{s.detail}</small></span></li>)}
          </ul>
        </div>}
        <p className="g-note">{result.uncertainty}</p>
        <div className="g-actions">
          <button type="button" className="g-btn" onClick={exportSession}><Download size={14} /> Exporter le dossier</button>
          <button type="button" className="g-btn g-btn--primary" onClick={restart}><RotateCcw size={14} /> Recommencer</button>
        </div>
      </section>}

      {!result?.complete && <form className="g-compose" onSubmit={submit}>
        <Seismograph tremors={witness.tremors} live={witness.live} aside={witness.aside} />
        <label className="g-sr" htmlFor="g-answer">Votre réponse</label>
        <div className="g-input">
          <textarea id="g-answer" value={draft} rows={2} maxLength={2000} disabled={busy} placeholder="Convainquez-le…"
            onChange={e => { witness.onChange(e, draft); setDraft(e.target.value) }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit() } }} />
          <button type="submit" className="g-send" disabled={busy || !draft.trim()} aria-label="Envoyer la réponse"><ArrowUp size={16} /></button>
        </div>
        <p className="g-hint"><span>Entrée : envoyer · Maj+Entrée : nouvelle ligne</span><span>{draft.length}/2000</span></p>
      </form>}

      {!result?.complete && result && result.signals.length > 0 && <details className="g-details">
        <summary><span className="g-micro">Observations du gardien · hors score</span><span className="g-count">{result.signals.length}</span></summary>
        <ul>{result.signals.map(s => <li key={s.id} data-side={s.weight > 0 ? 'ai' : 'human'}><b>{s.weight > 0 ? '+' : ''}{s.weight}</b><span>{s.label}<small>{s.detail}</small></span></li>)}</ul>
      </details>}
    </>}

    {error && <div className="g-error" role="alert"><ShieldAlert size={15} /><span>{error}</span>
      <button type="button" className="g-btn g-btn--ghost" onClick={() => { setError(''); if (!started) start() }}>Réessayer</button></div>}

    {(!started || result?.complete) && <footer className="g-foot"><span>Session éphémère · rien n’est conservé</span><span>Un jeu de déduction, pas une preuve</span></footer>}
  </section>
}
