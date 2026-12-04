import { useEffect, useRef, useState, type FormEvent } from 'react'
import { motion } from 'framer-motion'
import { ArrowUpRight, Fingerprint, Keyboard, ShieldAlert, Sparkles, RotateCcw, DoorOpen, Scale, Search, LockKeyhole, Send, ScanEye } from 'lucide-react'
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
      if (r.question) setTurns([...next, { role: 'guard', content: r.reply, reaction: r.reaction, question: r.question, trap: r.trap }])
      else if (r.reaction) setTurns([...next, { role: 'guard', content: r.reaction, reaction: r.reaction }])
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
          {result?.complete && <div className="verdict"><div className="verdict-stamp">RAPPORT FINAL <span>· CONFIDENTIEL</span></div><h3>{result.verdict === 'human' ? 'HUMAIN ?' : result.verdict === 'ai' ? 'IA ?' : 'INCONCLUSIF'}</h3>{result.punchline && <blockquote className="punchline">« {result.punchline} »</blockquote>}<p>{result.verdict_reasoning}</p><div className="facts"><div><span>CE QUI ACCUSE</span>{result.against?.length ? result.against.slice(0,4).map(s=><p key={s.id}><b>+{s.weight}</b> {s.label}<small>{s.detail}</small></p>) : <p className="none">Rien de mesurable.</p>}</div><div><span>CE QUI DISCULPE</span>{result.in_favour?.length ? result.in_favour.slice(0,4).map(s=><p key={s.id}><b className="cool">{s.weight}</b> {s.label}<small>{s.detail}</small></p>) : <p className="none">Rien de mesurable.</p>}</div></div><div className="scales">{([['TRIBUNAL', result.tribunal_suspicion], ['EMPREINTES', result.heuristic_suspicion], ['FINAL', result.suspicion]] as const).map(([label, value]) => <div key={label}><span>{label}</span><i><b style={{width:`${value}%`}}/></i><em>{value}%</em></div>)}</div><p className="uncertainty">{result.uncertainty}</p><div className="verdict-actions"><button className="restart-btn" onClick={exportSession}><ArrowUpRight size={15}/> EXPORTER LE DOSSIER</button><button className="restart-btn" onClick={restart}><RotateCcw size={15}/> RECOMMENCER</button></div></div>}
        </>}
        {error && <div className="error"><ShieldAlert size={16}/><span>{error}</span><button onClick={()=>{setError(''); if(!started) start()}}>RÉESSAYER</button></div>}
        <div className="panel-foot"><span><LockKeyhole size={12}/> SESSION ÉPHÉMÈRE · AUCUNE DONNÉE CONSERVÉE</span><span>NULL v.4.6</span></div>
      </article>
      <aside className="intel">
        <div className="meter panel"><div className="side-head"><span className="mini-label">INDICE DE SOUPÇON</span><span className="heuristic">HEURISTIQUE</span></div><div className="meter-number">{started && result ? result.suspicion : '—'}<small>{started && result ? '%' : ''}</small></div><div className="meter-track"><motion.div animate={{width:`${started ? result?.suspicion || 0 : 0}%`}}/></div><div className="meter-labels"><span>INEXPLICABLEMENT HUMAIN</span><span>UN PEU TROP LISSE</span></div><div className="round-indicator"><span>INTERROGATOIRE</span><b>{started ? `${result?.round || 0} / ${total}` : '— / 7'}</b></div>{result?.tactic && !result.complete && <div className="tactic"><span>PIÈGE EN COURS</span><b>{result.tactic}</b></div>}<div className="round-track">{Array.from({length:total},(_,i)=><i key={i} className={i<(result?.round||0)?'done':''}/>)}</div></div>
        <div className="agents panel"><div className="side-head"><span className="mini-label">LE TRIBUNAL</span><Scale size={16}/></div><div className="agent-row"><span className="agent-icon prosecutor"><Search size={15}/></span><div><b>LE PROCUREUR</b><p>{started && result ? result.prosecutor : 'Cherche la faille dans votre récit.'}</p></div><span className="agent-tag">ACCUSATION</span></div><div className="agent-row"><span className="agent-icon defender"><ShieldAlert size={15}/></span><div><b>LA DÉFENSE</b><p>{started && result ? result.defender : 'Cherche une raison de vous croire.'}</p></div><span className="agent-tag">CONTRE-ENQUÊTE</span></div></div>
        <div className="prints panel"><div className="side-head"><span className="mini-label">EMPREINTES MESURÉES</span><Keyboard size={15}/></div>{result?.signals?.length ? <div className="prints-list">{result.signals.map(sig=><div className="print" key={sig.id} title={sig.detail}><span>{sig.label}</span><b className={sig.weight<0?'cool':''}>{sig.weight>0?'+':''}{sig.weight}</b><p>{sig.detail}</p></div>)}</div> : <p className="prints-empty">Frappe, collages, typographie : NULL mesure, puis doute.</p>}</div>
        <div className="evidence panel"><div className="side-head"><span className="mini-label">PIÈCES À CONVICTION</span><span className="evidence-count">{result?.evidence.length || 0} / ∞</span></div>{result?.evidence.length ? <div className="evidence-list">{result.evidence.slice(-4).map((ev,i)=><div className="evidence-item" key={i}><Sparkles size={13}/><div><q>{ev.quote}</q><p>{ev.observation}</p></div><b className={ev.weight<0?'cool':''}>{ev.weight>0?'+':''}{ev.weight}</b></div>)}</div> : <div className="empty-evidence"><Fingerprint size={25}/><p>Les indices apparaîtront ici.<br/><span>Chaque mot peut devenir une piste.</span></p></div>}</div>
        <div className="disclaimer"><span>✳</span><p>Un jeu de déduction, pas une preuve. L’origine d’un texte ne se lit pas avec certitude dans ses mots.</p></div>
      </aside>
    </section>
    <footer className="footer"><span>NUIT DE L’INFO · CESI LYON</span><span>HUMAIN / MACHINE / AUTRE CHOSE</span><span>2046 — ACCÈS SOUS RÉSERVE</span></footer>
  </main>
}
