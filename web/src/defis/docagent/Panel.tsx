import { useRef, useState } from 'react'
import type { ChangeEvent, FormEvent, KeyboardEvent } from 'react'
import type { Exhibit, ExhibitDraft } from '../../shared/types'
import { useMuseum } from '../../shared/museum'
import { DocAgentError, reviewDraft } from './api'
import DiffView from './DiffView'
import { diffDrafts, download, fileSlug, toJson, toMarkdown } from './diff'
import { MAX_INSTRUCTION, MAX_TEXT } from './types'
import type { ReviewIssue, ReviewResponse } from './types'

interface ChatLine {
  from: 'user' | 'assistant'
  text: string
}

const button = 'btn'
const primary = 'btn btn-primary'
const field = 'field'
const subheading = 'micro text-bone'

const messageOf = (err: unknown) =>
  err instanceof DocAgentError ? err.message : "Une erreur est survenue. Réessayez dans un instant."

export default function Panel({ onClose }: { onClose: () => void }) {
  const { addExhibit } = useMuseum()
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState('')
  const [draft, setDraft] = useState<ExhibitDraft | null>(null)
  const [previous, setPrevious] = useState<ExhibitDraft | null>(null)
  const [issues, setIssues] = useState<ReviewIssue[]>([])
  const [summary, setSummary] = useState('')
  const [chat, setChat] = useState<ChatLine[]>([])
  const [instruction, setInstruction] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<Exhibit | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const hasErrors = issues.some((i) => i.level === 'error')
  const tooLong = text.length > MAX_TEXT

  function apply(res: ReviewResponse, before: ExhibitDraft | null) {
    setPrevious(before)
    setDraft(res.draft)
    setIssues(res.issues)
    setSummary(res.summary)
  }

  async function analyse() {
    if (busy || !text.trim() || tooLong) return
    setBusy(true)
    setError('')
    try {
      const res = await reviewDraft({ text })
      apply(res, null)
      setChat([])
      setCreated(null)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  async function sendInstruction(event: FormEvent) {
    event.preventDefault()
    const request = instruction.trim()
    if (busy || !draft || !request) return
    setBusy(true)
    setError('')
    setChat((c) => [...c, { from: 'user', text: request }])
    setInstruction('')
    try {
      const res = await reviewDraft({ text, instruction: request, draft })
      apply(res, draft)
      setChat((c) => [...c, { from: 'assistant', text: 'Fiche mise à jour. Vérifiez les modifications ci-dessous.' }])
    } catch (err) {
      const message = messageOf(err)
      setError(message)
      setChat((c) => [...c, { from: 'assistant', text: `Je n'ai pas pu appliquer cette demande. ${message}` }])
    } finally {
      setBusy(false)
    }
  }

  async function accept() {
    if (busy || !draft || hasErrors) return
    setBusy(true)
    setError('')
    try {
      setCreated(await addExhibit(draft))
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      setText(String(reader.result ?? ''))
      setFileName(file.name)
    }
    reader.onerror = () => setError('Impossible de lire ce fichier.')
    reader.readAsText(file)
  }

  function reset() {
    setText('')
    setFileName('')
    setDraft(null)
    setPrevious(null)
    setIssues([])
    setSummary('')
    setChat([])
    setCreated(null)
    setError('')
    if (fileRef.current) fileRef.current.value = ''
  }

  const submitWithCtrlEnter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      void analyse()
    }
  }

  return (
    <section
      aria-label="Le bureau du conservateur"
      className="flex h-full flex-col gap-6 p-4 text-bone sm:p-6"
    >
      <header className="flex items-start justify-between gap-3">
        <h2 className="headline text-5xl">Le bureau du conservateur</h2>
        <button type="button" onClick={onClose} className={button}>
          Fermer
        </button>
      </header>

      <div className="flex flex-col gap-2">
        <label htmlFor="docagent-text" className={subheading}>
          Texte à transformer en fiche d&apos;exposition
        </label>
        <textarea
          id="docagent-text"
          rows={7}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={submitWithCtrlEnter}
          className={field}
          aria-describedby="docagent-count"
        />
        <p id="docagent-count" className={`font-mono text-xs ${tooLong ? 'font-semibold text-amber' : 'text-bone-dim'}`}>
          {text.length} / {MAX_TEXT} caractères · Ctrl+Entrée pour analyser
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="docagent-file" className="text-sm text-bone-dim">
            Ou importer un fichier .txt / .md
          </label>
          <input
            ref={fileRef}
            id="docagent-file"
            type="file"
            accept=".txt,.md,text/plain,text/markdown"
            onChange={importFile}
            className="max-w-full text-sm text-bone-dim file:mr-3 file:cursor-pointer file:border file:border-memory file:bg-transparent file:px-3 file:py-1.5 file:font-mono file:text-xs file:tracking-[0.14em] file:text-bone file:uppercase hover:file:border-amber hover:file:text-amber"
          />
          {fileName && <span className="font-mono text-xs text-bone-dim">{fileName} chargé</span>}
        </div>
        <button
          type="button"
          onClick={() => void analyse()}
          disabled={busy || !text.trim() || tooLong}
          className={`${primary} self-start`}
        >
          Analyser
        </button>
      </div>

      <p role="status" aria-live="polite" className="micro text-amber">
        {busy ? 'Le conservateur réfléchit…' : ''}
      </p>
      {error && (
        <p role="alert" className="border border-dashed border-amber bg-night p-3 text-bone">
          {error}
        </p>
      )}

      {draft && !created && (
        <>
          <section aria-labelledby="docagent-issues" className="flex flex-col gap-2">
            <h3 id="docagent-issues" className={subheading}>
              Contrôle de cohérence
            </h3>
            {issues.length === 0 ? (
              <p className="text-future">Aucun problème détecté.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {issues.map((issue, i) => (
                  <li
                    key={i}
                    className={`border bg-night p-3 text-bone ${
                      issue.level === 'error' ? 'border-amber shadow-[0_0_24px_rgb(255_179_71/0.25)]' : 'border-dashed border-amber-deep'
                    }`}
                  >
                    <strong className={`micro mr-1 ${issue.level === 'error' ? 'text-amber' : 'text-bone'}`}>
                      {issue.level === 'error' ? 'Erreur' : 'Alerte'} :{' '}
                    </strong>
                    {issue.message}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="docagent-summary" className="flex flex-col gap-2">
            <h3 id="docagent-summary" className={subheading}>
              Résumé
            </h3>
            <p className="whitespace-pre-wrap border border-night-3 bg-night p-3 text-bone-dim">{summary}</p>
          </section>

          <DiffView diffs={diffDrafts(previous, draft)} isNew={previous === null} />

          <section aria-labelledby="docagent-chat" className="flex flex-col gap-2">
            <h3 id="docagent-chat" className={subheading}>
              Demander une correction
            </h3>
            <ol role="log" aria-live="polite" className="flex flex-col gap-2">
              {chat.map((line, i) => (
                <li
                  key={i}
                  className={`max-w-[90%] border p-2 ${
                    line.from === 'user' ? 'self-end border-amber text-bone' : 'self-start border-night-3 bg-night text-bone-dim'
                  }`}
                >
                  <span className="sr-only">{line.from === 'user' ? 'Vous : ' : 'Conservateur : '}</span>
                  {line.text}
                </li>
              ))}
            </ol>
            <form onSubmit={(e) => void sendInstruction(e)} className="flex flex-col gap-2">
              <label htmlFor="docagent-instruction" className="text-sm text-bone-dim">
                Votre demande (ex. « raccourcis le titre », « passe en ton plus neutre »)
              </label>
              <textarea
                id="docagent-instruction"
                rows={2}
                maxLength={MAX_INSTRUCTION}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                className={field}
              />
              <button type="submit" disabled={busy || !instruction.trim()} className={`${button} self-start`}>
                Envoyer
              </button>
            </form>
          </section>

          <div className="flex flex-wrap gap-3 border-t border-night-3 pt-4">
            <button
              type="button"
              onClick={() => download(`${fileSlug(draft.title)}.md`, 'text/markdown', toMarkdown(draft))}
              className={button}
            >
              Exporter en Markdown
            </button>
            <button
              type="button"
              onClick={() => download(`${fileSlug(draft.title)}.json`, 'application/json', toJson(draft))}
              className={button}
            >
              Exporter en JSON
            </button>
            <button
              type="button"
              onClick={() => void accept()}
              disabled={busy || hasErrors}
              aria-describedby={hasErrors ? 'docagent-blocked' : undefined}
              className={primary}
            >
              Accepter
            </button>
          </div>
          {hasErrors && (
            <p id="docagent-blocked" className="text-sm text-amber">
              Corrigez les erreurs ci-dessus (par exemple avec une demande) avant d&apos;accepter.
            </p>
          )}
        </>
      )}

      {created && (
        <div role="status" className="flex flex-col gap-3 border border-future bg-night p-4">
          <p className="text-bone">La fiche « {created.title} » est maintenant dans le musée.</p>
          <a
            href={`/expo/${created.id}`}
            className="text-link self-start font-mono text-sm break-all"
          >
            Voir l&apos;exposé : /expo/{created.id}
          </a>
          <button type="button" onClick={reset} className={`${button} self-start`}>
            Nouvelle fiche
          </button>
        </div>
      )}
    </section>
  )
}
