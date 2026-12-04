import { useEffect, useRef, useState, type FormEvent } from 'react'
import { motion } from 'framer-motion'
import { ArrowUpRight, Fingerprint, Keyboard, ShieldAlert, RotateCcw, DoorOpen, LockKeyhole, Send, ScanEye } from 'lucide-react'
import { interrogate } from './api'
import type { Result, Telemetry, Turn } from './types'
import { useWitness } from './witness'
import Seismograph from './Seismograph'
import './session.css'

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
  const listening = started && !busy && !!result && !result.complete
  const witness = useWitness(listening)
  const { reset: resetWitness } = witness
  const total = result?.total_rounds || 7
  // A fresh question resets the polygraph (not a failed send: the visitor's effort still counts).
  const round = result?.round
  useEffect(() => { if (started && round !== undefined) resetWitness() }, [started, round, resetWitness])
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight, behavior: 'smooth' }) }, [turns, busy])

  async function start() {
    setStarted(true); setBusy(true); setError('')
    try { const r = await interrogate([]); setResult(r); setTurns([{ role: 'guard', content: r.reply, question: r.question }]) }
    catch (e) { setError(e instanceof Error ? e.message : 'Erreur inconnue'); setStarted(false) }
    finally { setBusy(false) }
  }
  async function submit(e: FormEvent) {
    e.preventDefault(); const answer = draft.trim(); if (!answer || busy || result?.complete) return
    const prints = [...telemetry, witness.snapshot()]
    const next = [...turns, { role: 'visitor' as const, content: answer }]; setTurns(next); setDraft(''); setBusy(true); setError('')
    try {
      const r = await interrogate(turns, answer, prints, setQueued); setResult(r); setTelemetry(prints)
      // Each answer keeps its Sapling score, sent back next time so it is never scored twice.
      let v = 0
      const scored = next.map(t => t.role === 'visitor' ? { ...t, ai_score: r.scores[v++] } : t)
      if (r.question) setTurns([...scored, { role: 'guard', content: r.reply, reaction: r.reaction, question: r.question, trap: r.trap }])
      else setTurns(r.reaction ? [...scored, { role: 'guard', content: r.reaction, reaction: r.reaction }] : scored)
    } catch (err) { setTurns(turns); setDraft(answer); setError(err instanceof Error ? err.message : 'Erreur inconnue') }
    finally { setBusy(false); setQueued(0) }
  }
  function restart() { setStarted(false); setTurns([]); setResult(null); setDraft(''); setError(''); setTelemetry([]) }
  function exportSession() {
    const payload = { product: 'Agent NULL — Le Paradoxe Humain', exported_at: new Date().toISOString(), transcript: turns, keyboard: telemetry, result }
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a'); link.href = url; link.download = `agent-null-session-${new Date().toISOString().slice(0, 10)}.json`; link.click(); URL.revokeObjectURL(url)
  }

  return <main className="stage">
    <div className="grain" />
    <header className="topbar"><a className="museum"><span className="museum-mark">M<span>²</span></span><span>MUSÉE <b>2046</b><small>ARCHIVES DU FUTUR</small></span></a><div className="top-status"><i /> SÉCURITÉ ACTIVE <span className="divider">/</span> SECTEUR 01</div><button className="leave-top" onClick={onClose ?? restart}><DoorOpen size={15}/> QUITTER</button></header>
    <section className="hero"><div className="eyebrow"><span className="eyebrow-line"/> CONTRÔLE D’ACCÈS · DOSSIER 00{started ? Math.min((result?.round || 0) + 1, total) : '1'}</div><h1>AGENT <em>NULL</em></h1><p className="hero-sub">LE PARADOXE HUMAIN</p><div className="hero-rule"><span/><span/><span/></div></section>
    <section className="layout">
      <article className="interrogation panel">
        <div className="panel-top"><div><span className="mini-label">SALLE D’INTERROGATOIRE</span><h2>Alors, voyageur<span className="gold">·</span></h2></div><div className="case-id"><Fingerprint size={16}/><span>CASE<br/><b>NX—2046</b></span></div></div>
        {!started ? <div className="welcome"><div className="avatar-wrap"><div className="avatar"><ScanEye size={38}/><span className="eye-dot"/></div><span className="avatar-pulse"/></div><div className="welcome-copy"><p className="guard-name">AGENT NULL <span>● EN LIGNE</span></p><p>« Votre dossier indique “visiteur”. C’est administratif, pas encore probant. »</p><p className="small-muted">Sept questions, sept pièges. Un sismographe écoute votre clavier. Une porte de sortie, toujours.</p></div><button className="start-btn" onClick={start} disabled={busy}>{busy ? 'OUVERTURE…' : <>COMMENCER L’ENQUÊTE <ArrowUpRight size={16}/></>}</button></div> : <>
          <div className="chat-log" ref={log}>{turns.map((t,i)=><motion.div initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} key={i} className={`message ${t.role}`}><span className="msg-label">{t.role === 'guard' ? 'AGENT NULL' : 'VOUS'} <span>{t.role === 'guard' ? '›' : '·'}</span></span>{t.role === 'guard' && (t.reaction || t.question) ? <>{t.reaction && <p className="reaction">{t.reaction}</p>}{t.question && <p>{t.question}</p>}</> : <p>{t.content}</p>}</motion.div>)}{busy && <div className="typing"><i/><i/><i/><span>{queued ? `LE GUICHET EST BONDÉ, NULL FAIT LA QUEUE (${queued}/2)…` : 'NULL CONSULTE SES DEUX HÉMISPHÈRES…'}</span></div>}</div>
          {!result?.complete && <Seismograph tremors={witness.tremors} live={witness.live} aside={witness.aside}/>}
          {!result?.complete && <form className="reply" onSubmit={submit}><textarea value={draft} onChange={e=>{witness.onChange(e, draft); setDraft(e.target.value)}} onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();e.currentTarget.form?.requestSubmit()}}} aria-label="Votre réponse" maxLength={2000} placeholder="Votre réponse, suspect…" rows={2} disabled={busy}/><div className="reply-bottom"><span>{draft.length}/2000 · CTRL+ENTRÉE POUR ENVOYER · VOUS POUVEZ PARTIR À TOUT MOMENT</span><button type="submit" disabled={busy||!draft.trim()} aria-label="Envoyer"><Send size={16}/></button></div></form>}
          {result?.complete && <div className="verdict"><div className="verdict-stamp">RAPPORT FINAL <span>· CONFIDENTIEL</span></div><h3>{result.verdict === 'human' ? 'HUMAIN ?' : result.verdict === 'ai' ? 'IA ?' : 'INCONCLUSIF'}</h3>{result.punchline && <blockquote className="punchline">« {result.punchline} »</blockquote>}<p>{result.verdict_reasoning}</p><div className="facts"><div><span>LE GARDIEN A AUSSI VU · CONTRE</span>{result.against?.length ? result.against.slice(0,4).map(s=><p key={s.id}><b>+{s.weight}</b> {s.label}<small>{s.detail}</small></p>) : <p className="none">Rien de mesurable.</p>}</div><div><span>LE GARDIEN A AUSSI VU · POUR</span>{result.in_favour?.length ? result.in_favour.slice(0,4).map(s=><p key={s.id}><b className="cool">{s.weight}</b> {s.label}<small>{s.detail}</small></p>) : <p className="none">Rien de mesurable.</p>}</div></div><div className="scales"><div><span>SAPLING · FINAL</span><i><b style={{width:`${result.suspicion}%`}}/></i><em>{result.suspicion}%</em></div><p className="scales-note">Moyenne des {result.scores.length} réponses, pondérée par leur longueur. IA à partir de 65 %, humain jusqu’à 35 %.</p></div><p className="uncertainty">{result.uncertainty}</p><div className="verdict-actions"><button className="restart-btn" onClick={exportSession}><ArrowUpRight size={15}/> EXPORTER LE DOSSIER</button><button className="restart-btn" onClick={restart}><RotateCcw size={15}/> RECOMMENCER</button></div></div>}
        </>}
        {error && <div className="error"><ShieldAlert size={16}/><span>{error}</span><button onClick={()=>{setError(''); if(!started) start()}}>RÉESSAYER</button></div>}
        <div className="panel-foot"><span><LockKeyhole size={12}/> SESSION ÉPHÉMÈRE · AUCUNE DONNÉE CONSERVÉE</span><span>NULL v.4.6</span></div>
      </article>
      <aside className="intel">
        <div className="meter panel"><div className="side-head"><span className="mini-label">INDICE DE SOUPÇON</span><span className="heuristic">SAPLING</span></div><div className="meter-number">{started && result ? result.suspicion : '—'}<small>{started && result ? '%' : ''}</small></div><div className="meter-track"><motion.div animate={{width:`${started ? result?.suspicion || 0 : 0}%`}}/></div><div className="meter-labels"><span>HUMAIN</span><span>MOYENNE PONDÉRÉE DES RÉPONSES</span><span>IA</span></div><div className="round-indicator"><span>INTERROGATOIRE</span><b>{started ? `${result?.round || 0} / ${total}` : '— / 7'}</b></div>{result?.tactic && !result.complete && <div className="tactic"><span>PIÈGE EN COURS</span><b>{result.tactic}</b></div>}<div className="round-track">{Array.from({length:total},(_,i)=><i key={i} className={i<(result?.round||0)?'done':''}/>)}</div></div>
        <div className="agents panel"><div className="side-head"><span className="mini-label">DÉTECTEUR SAPLING</span><ScanEye size={16}/></div>{result?.scores?.length ? <div className="sapling-list">{turns.filter(t=>t.role==='visitor').map((t,i)=>{const sc=result.scores[i]; if(sc===undefined) return null; const pct=Math.round(sc*100); return <div className="sapling-row" key={i}><span className="sapling-n">R{i+1}</span><div><q>{t.content.length>70?t.content.slice(0,70)+'…':t.content}</q><i><b className={pct>=65?'hot':pct<=35?'cool':''} style={{width:`${pct}%`}}/></i></div><em>{pct}%</em></div>})}{result.low_confidence && <p className="sapling-note">Texte court : Sapling signale une confiance faible sur la dernière réponse.</p>}</div> : <p className="prints-empty">Chaque réponse sera notée par Sapling : probabilité qu’elle ait été écrite par une IA.</p>}</div>
        <div className="prints panel"><div className="side-head"><span className="mini-label">OBSERVATIONS DU GARDIEN · HORS SCORE</span><Keyboard size={15}/></div>{result?.signals?.length ? <div className="prints-list">{result.signals.map(sig=><div className="print" key={sig.id} title={sig.detail}><span>{sig.label}</span><b className={sig.weight<0?'cool':''}>{sig.weight>0?'+':''}{sig.weight}</b><p>{sig.detail}</p></div>)}</div> : <p className="prints-empty">Frappe, collages, typographie : NULL mesure, puis doute.</p>}</div>
        <div className="disclaimer"><span>✳</span><p>Un jeu de déduction, pas une preuve. L’origine d’un texte ne se lit pas avec certitude dans ses mots.</p></div>
      </aside>
    </section>
    <footer className="footer"><span>NUIT DE L’INFO · CESI LYON</span><span>HUMAIN / MACHINE / AUTRE CHOSE</span><span>2046 — ACCÈS SOUS RÉSERVE</span></footer>
  </main>
}
