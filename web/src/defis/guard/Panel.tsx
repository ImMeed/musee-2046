import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { askGuard, GuardError } from './api'
import type { GuardMessage, Verdict } from './api'

const GREETING =
  "Halte-là, voyageur. Je garde ce musée depuis des années et quelqu'un m'a prévenu : une IA s'est glissée parmi les visiteurs. Quelques questions, et je saurai si c'est toi. Alors, pour commencer : comment s'est passée ta journée ?"
const MAX_LENGTH = 1000
const MAX_ANSWERS = 8

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300'
const button = `rounded border border-stone-400 px-4 py-2 hover:bg-stone-700 disabled:opacity-50 ${focusRing}`

const startMessages = (): GuardMessage[] => [{ role: 'assistant', content: GREETING }]

function VerdictCard({ verdict }: { verdict: Verdict }) {
  return (
    <section
      aria-labelledby="guard-verdict-title"
      className="rounded border border-amber-300 bg-stone-800 p-4"
    >
      <h3 id="guard-verdict-title" className="text-lg font-semibold">
        Verdict du gardien : {verdict.label}
      </h3>
      <p className="text-sm text-stone-300">Confiance : {verdict.confidence} %</p>
      {verdict.reasons.length > 0 && (
        <>
          <h4 className="mt-3 font-medium">Mes raisons</h4>
          <ul className="list-disc pl-5 text-stone-200">
            {verdict.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </>
      )}
      {verdict.doubt && (
        <p className="mt-3 text-stone-200">
          <span className="font-medium">Mon doute : </span>
          {verdict.doubt}
        </p>
      )}
    </section>
  )
}

export default function Panel({ onClose }: { onClose: () => void }) {
  const [messages, setMessages] = useState<GuardMessage[]>(startMessages)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [verdict, setVerdict] = useState<Verdict | null>(null)
  const [finished, setFinished] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' })
  }, [messages, verdict, error, busy])

  const answers = messages.filter((m) => m.role === 'user').length

  async function ask(history: GuardMessage[]) {
    setBusy(true)
    setError(null)
    try {
      const result = await askGuard(history)
      if (!alive.current) return
      setMessages([...history, { role: 'assistant', content: result.reply }])
      if (result.done) {
        setVerdict(result.verdict ?? null)
        setFinished(true)
      }
    } catch (err) {
      if (!alive.current) return
      setError(err instanceof GuardError ? err.message : 'Le gardien ne répond pas.')
    } finally {
      if (alive.current) {
        setBusy(false)
        setTimeout(() => inputRef.current?.focus(), 0)
      }
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const text = draft.trim()
    if (!text || busy || finished) return
    setDraft('')
    const history: GuardMessage[] = [...messages, { role: 'user', content: text }]
    setMessages(history)
    void ask(history)
  }

  function restart() {
    setMessages(startMessages())
    setVerdict(null)
    setFinished(false)
    setError(null)
    setDraft('')
    setTimeout(() => inputRef.current?.focus(), 0)
  }

  const lastIsUser = messages[messages.length - 1]?.role === 'user'

  return (
    <section aria-labelledby="guard-title" className="flex h-full min-h-0 flex-col gap-3 p-4 sm:p-6">
      <header className="flex items-center justify-between gap-3">
        <h2 id="guard-title" className="text-2xl font-semibold">
          Le gardien
        </h2>
        <button type="button" onClick={onClose} className={button}>
          Quitter
        </button>
      </header>

      <div
        role="log"
        aria-live="polite"
        aria-label="Conversation avec le gardien"
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1"
      >
        {messages.map((m, i) => (
          <p
            key={i}
            className={
              m.role === 'assistant'
                ? 'max-w-[90%] self-start rounded bg-stone-800 px-3 py-2 text-stone-100'
                : 'max-w-[90%] self-end rounded bg-amber-200 px-3 py-2 text-stone-900'
            }
          >
            <span className="sr-only">{m.role === 'assistant' ? 'Le gardien : ' : 'Toi : '}</span>
            {m.content}
          </p>
        ))}
        {busy && (
          <p role="status" className="self-start text-stone-300 italic">
            Le gardien réfléchit…
          </p>
        )}
        {verdict && <VerdictCard verdict={verdict} />}
        <div ref={endRef} />
      </div>

      {error && (
        <div role="alert" className="rounded border border-red-400 bg-stone-800 p-3 text-red-200">
          <p>{error}</p>
          {lastIsUser && (
            <button
              type="button"
              onClick={() => void ask(messages)}
              disabled={busy}
              className={`mt-2 ${button}`}
            >
              Réessayer
            </button>
          )}
        </div>
      )}

      {finished ? (
        <div className="flex gap-3">
          <button type="button" onClick={restart} className={button}>
            Recommencer
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-2">
          <label htmlFor="guard-input" className="text-sm text-stone-300">
            Ta réponse ({Math.min(answers, MAX_ANSWERS)}/{MAX_ANSWERS} réponses données)
          </label>
          <textarea
            id="guard-input"
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                e.currentTarget.form?.requestSubmit()
              }
            }}
            maxLength={MAX_LENGTH}
            rows={2}
            disabled={busy}
            className={`w-full resize-none rounded border border-stone-400 bg-stone-900 p-2 text-stone-100 disabled:opacity-60 ${focusRing}`}
          />
          <button
            type="submit"
            disabled={busy || draft.trim() === ''}
            className={`self-end ${button}`}
          >
            Envoyer
          </button>
        </form>
      )}
    </section>
  )
}
