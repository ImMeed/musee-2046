import { useCallback, useEffect, useRef, useState } from 'react'
import styles from './WakeUp.module.css'
import { AWAKE_KEY, REPLAY_EVENT, readStorage, writeStorage } from './storage'
import { useReducedMotion } from './useMediaQuery'

export const PROMPT = "> imagine le musée des réussites de l'humanité, 2046_"
export const MESSAGE = "souvenirs du futur : 23 % … ils s'effacent"

type Phase = 'typing' | 'glitch' | 'message' | 'leaving'

const TYPE_STEP_MS = 30
const GLITCH_AT = 1900
const MESSAGE_AT = 2400
const LEAVE_AT = 4700
const DONE_AT = 5400

interface WakeUpProps {
  force?: boolean
}

export default function WakeUp({ force = false }: WakeUpProps) {
  const enabled = force || import.meta.env.MODE !== 'test'
  const [open, setOpen] = useState(() => enabled && readStorage(AWAKE_KEY) === null)

  useEffect(() => {
    if (!enabled) return
    const replay = () => setOpen(true)
    window.addEventListener(REPLAY_EVENT, replay)
    return () => window.removeEventListener(REPLAY_EVENT, replay)
  }, [enabled])

  const close = useCallback(() => setOpen(false), [])

  if (!open) return null
  return <Overlay onDone={close} />
}

function Overlay({ onDone }: { onDone: () => void }) {
  const reduced = useReducedMotion()
  const [phase, setPhase] = useState<Phase>('typing')
  const [typed, setTyped] = useState(0)
  const dialog = useRef<HTMLDivElement>(null)
  const returnTo = useRef<Element | null>(null)
  const finished = useRef(false)

  const finish = useCallback(() => {
    if (finished.current) return
    finished.current = true
    writeStorage(AWAKE_KEY, '1')
    onDone()
  }, [onDone])

  useEffect(() => {
    returnTo.current = document.activeElement
    dialog.current?.focus()
    return () => {
      const target = returnTo.current
      if (target instanceof HTMLElement && target !== document.body && target.isConnected) target.focus()
    }
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      finish()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [finish])

  useEffect(() => {
    if (reduced) return
    const typing = setInterval(() => setTyped((n) => Math.min(n + 1, PROMPT.length)), TYPE_STEP_MS)
    const timers = [
      setTimeout(() => setPhase('glitch'), GLITCH_AT),
      setTimeout(() => setPhase('message'), MESSAGE_AT),
      setTimeout(() => setPhase('leaving'), LEAVE_AT),
      setTimeout(finish, DONE_AT),
    ]
    return () => {
      clearInterval(typing)
      timers.forEach(clearTimeout)
    }
  }, [reduced, finish])

  const showMessage = reduced || phase === 'message' || phase === 'leaving'
  const prompt = reduced ? PROMPT : PROMPT.slice(0, typed)

  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label="Réveil du musée"
      tabIndex={-1}
      onClick={finish}
      className={`fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center gap-6 bg-night px-6 font-mono text-bone transition-opacity duration-700 ease-glide focus:outline-none ${
        phase === 'leaving' ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div className="w-full max-w-2xl">
        <p
          className={`min-h-6 text-sm tracking-wide sm:text-base ${phase === 'glitch' ? styles.glitch : ''}`}
        >
          {prompt}
        </p>
        {showMessage && (
          <p className={`mt-6 text-sm tracking-wide text-amber sm:text-base ${reduced ? '' : styles.rise}`}>
            {MESSAGE}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation()
          finish()
        }}
        className="border border-night-3 bg-night-2 px-4 py-2 text-xs uppercase tracking-widest text-bone-dim transition-colors duration-200 hover:border-amber hover:text-amber focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber"
      >
        {reduced ? 'Entrer' : 'Passer'}
      </button>
    </div>
  )
}
