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

const button =
  'rounded border border-stone-400 px-4 py-2 hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300'
const primary = `${button} border-amber-300 bg-amber-300 font-semibold text-stone-950 hover:bg-amber-200`
const field =
  'w-full rounded border border-stone-500 bg-stone-900 p-2 text-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300'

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
      className="flex h-full flex-col gap-5 overflow-y-auto p-4 text-stone-100 sm:p-6"
    >
      <header className="flex items-start justify-between gap-3">
        <h2 className="text-2xl font-semibold">Le bureau du conservateur</h2>
        <button type="button" onClick={onClose} className={button}>
          Fermer
        </button>
      </header>

      <div className="flex flex-col gap-2">
        <label htmlFor="docagent-text" className="font-medium">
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
        <p id="docagent-count" className={`text-sm ${tooLong ? 'text-red-300' : 'text-stone-300'}`}>
          {text.length} / {MAX_TEXT} caractères · Ctrl+Entrée pour analyser
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="docagent-file" className="text-sm text-stone-300">
            Ou importer un fichier .txt / .md
          </label>
          <input
            ref={fileRef}
            id="docagent-file"
            type="file"
            accept=".txt,.md,text/plain,text/markdown"
            onChange={importFile}
            className="max-w-full text-sm file:mr-3 file:rounded file:border file:border-stone-400 file:bg-transparent file:px-3 file:py-1 file:text-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
          />
          {fileName && <span className="text-sm text-stone-300">{fileName} chargé</span>}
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

      <p role="status" aria-live="polite" className="text-amber-200">
        {busy ? 'Le conservateur réfléchit…' : ''}
      </p>
      {error && (
        <p role="alert" className="rounded border border-red-400 bg-red-950 p-3 text-red-100">
          {error}
        </p>
      )}

      {draft && !created && (
        <>
          <section aria-labelledby="docagent-issues" className="flex flex-col gap-2">
            <h3 id="docagent-issues" className="text-lg font-semibold">
              Contrôle de cohérence
            </h3>
            {issues.length === 0 ? (
              <p className="text-emerald-300">Aucun problème détecté.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {issues.map((issue, i) => (
                  <li
                    key={i}
                    className={`rounded border p-2 ${
                      issue.level === 'error'
                        ? 'border-red-400 bg-red-950 text-red-100'
                        : 'border-amber-400 bg-amber-950 text-amber-100'
                    }`}
                  >
                    <strong>{issue.level === 'error' ? 'Erreur' : 'Alerte'} : </strong>
                    {issue.message}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="docagent-summary" className="flex flex-col gap-2">
            <h3 id="docagent-summary" className="text-lg font-semibold">
              Résumé
            </h3>
            <p className="whitespace-pre-wrap rounded border border-stone-600 p-3 text-stone-200">{summary}</p>
          </section>

          <DiffView diffs={diffDrafts(previous, draft)} isNew={previous === null} />

          <section aria-labelledby="docagent-chat" className="flex flex-col gap-2">
            <h3 id="docagent-chat" className="text-lg font-semibold">
              Demander une correction
            </h3>
            <ol role="log" aria-live="polite" className="flex flex-col gap-2">
              {chat.map((line, i) => (
                <li
                  key={i}
                  className={`max-w-[90%] rounded p-2 ${
                    line.from === 'user' ? 'self-end bg-stone-700' : 'self-start bg-stone-800'
                  }`}
                >
                  <span className="sr-only">{line.from === 'user' ? 'Vous : ' : 'Conservateur : '}</span>
                  {line.text}
                </li>
              ))}
            </ol>
            <form onSubmit={(e) => void sendInstruction(e)} className="flex flex-col gap-2">
              <label htmlFor="docagent-instruction" className="text-sm text-stone-300">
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

          <div className="flex flex-wrap gap-3 border-t border-stone-700 pt-4">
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
            <p id="docagent-blocked" className="text-sm text-red-300">
              Corrigez les erreurs ci-dessus (par exemple avec une demande) avant d&apos;accepter.
            </p>
          )}
        </>
      )}

      {created && (
        <div role="status" className="flex flex-col gap-3 rounded border border-emerald-400 bg-emerald-950 p-4">
          <p className="text-emerald-100">La fiche « {created.title} » est maintenant dans le musée.</p>
          <a
            href={`/expo/${created.id}`}
            className="self-start text-amber-200 underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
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
