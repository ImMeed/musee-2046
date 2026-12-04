import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { setGuardMood } from '../../shared/guardMood'
import { askGuard, GuardError } from './api'
import type { GuardMessage, Verdict } from './api'

const GREETING =
  "Halte-là, voyageur. Je garde ce musée depuis des années et quelqu'un m'a prévenu : une IA s'est glissée parmi les visiteurs. Quelques questions, et je saurai si c'est toi. Alors, pour commencer : comment s'est passée ta journée ?"
const MAX_LENGTH = 1000
const MAX_ANSWERS = 8
const SPEAKING_MS = 1500

const button = 'btn'

const startMessages = (): GuardMessage[] => [{ role: 'assistant', content: GREETING }]

function VerdictCard({ verdict }: { verdict: Verdict }) {
  return (
    <section
      aria-labelledby="guard-verdict-title"
      className="border border-amber bg-night p-4 shadow-[0_0_24px_rgb(255_179_71/0.25)]"
    >
      <p aria-hidden="true" className="micro mb-2 text-amber">
        Verdict
      </p>
      <h3 id="guard-verdict-title" className="headline text-3xl">
        Verdict du gardien : {verdict.label}
      </h3>
      <p className="micro mt-2">Confiance : {verdict.confidence} %</p>
      {verdict.reasons.length > 0 && (
        <>
          <h4 className="micro mt-4 mb-2 text-bone">Mes raisons</h4>
          <ul className="list-disc space-y-1 pl-5 text-bone-dim marker:text-amber">
            {verdict.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </>
      )}
      {verdict.doubt && (
        <p className="mt-4 text-bone-dim">
          <span className="font-semibold text-bone">Mon doute : </span>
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
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      clearTimeout(idleTimer.current)
      setGuardMood('idle')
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
    clearTimeout(idleTimer.current)
    setGuardMood('thinking')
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
      if (result.done && result.verdict) {
        setGuardMood(`verdict:${result.verdict.label}`)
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
    clearTimeout(idleTimer.current)
    setGuardMood('idle')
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
        <h2 id="guard-title" className="headline text-5xl">
          Le gardien
        </h2>
        <button
          type="button"
          onClick={() => {
            setGuardMood('idle')
            onClose()
          }}
          className={button}
        >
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
                ? 'max-w-[90%] self-start border border-night-3 bg-night px-3 py-2 text-bone'
                : 'max-w-[90%] self-end border border-amber bg-amber px-3 py-2 text-night'
            }
          >
            <span className="sr-only">{m.role === 'assistant' ? 'Le gardien : ' : 'Toi : '}</span>
            {m.content}
          </p>
        ))}
        {busy && (
          <p role="status" className="micro self-start text-amber">
            Le gardien réfléchit…
          </p>
        )}
        {verdict && <VerdictCard verdict={verdict} />}
        <div ref={endRef} />
      </div>

      {error && (
        <div role="alert" className="border border-dashed border-amber bg-night p-3 text-bone">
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
          <label htmlFor="guard-input" className="micro">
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
            className="field resize-none"
          />
          <button
            type="submit"
            disabled={busy || draft.trim() === ''}
            className={`btn-primary self-end ${button}`}
          >
            Envoyer
          </button>
        </form>
      )}
    </section>
  )
}
