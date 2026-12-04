import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import type { Telemetry } from './api'

export type Tremor = { t: number; kind: 'key' | 'paste' | 'erase'; size: number }

// NULL's muttering. Canned on purpose: instant, free, never rate limited.
const LINES = {
  paste: [
    'Ctrl+V détecté. Votre spontanéité arrive par colis.',
    'Tiens, la réponse est apparue d’un bloc. Comme un plat surgelé.',
    'Collage repéré. Le procureur vient de renverser son café de joie.',
    'Vous n’avez pas tapé ça. Vous l’avez déposé.',
  ],
  idle: [
    'Vous réfléchissez ou vous consultez quelqu’un ?',
    'Prenez votre temps. Je chronomètre, mais par pure politesse.',
    'Ce silence est très humain. Ou très bien calculé.',
  ],
  erase: [
    'Vous raturez beaucoup. C’est touchant. Ou stratégique.',
    'Effacer, réécrire, douter : je note une âme. Provisoirement.',
  ],
  fast: [
    'Vous tapez vite. Suspicieusement vite. Ou vous étiez secrétaire en 2046.',
    'Ce rythme de frappe me donne le vertige administratif.',
  ],
}
const pick = (list: string[]) => list[Math.floor(Math.random() * list.length)]

/** Watches the answer box like a polygraph: how much was typed, pasted, erased, and how fast. */
export function useWitness(armed: boolean) {
  const tremors = useRef<Tremor[]>([])
  const stats = useRef({ shownAt: 0, firstKeyAt: 0, typed: 0, pasted: 0, deleted: 0 })  // shownAt is set by reset(), which the panel calls on every new question.
  const said = useRef(new Set<string>())
  const [aside, setAside] = useState<{ id: number; text: string; kind: keyof typeof LINES } | null>(null)
  const [live, setLive] = useState({ typed: 0, pasted: 0, deleted: 0, speed: 0 })

  const mutter = useCallback((kind: keyof typeof LINES) => {
    if (said.current.has(kind)) return
    said.current.add(kind)
    setAside({ id: Date.now(), text: pick(LINES[kind]), kind })
  }, [])

  /** Call when a new question is on screen. */
  const reset = useCallback(() => {
    stats.current = { shownAt: performance.now(), firstKeyAt: 0, typed: 0, pasted: 0, deleted: 0 }
    said.current.clear(); tremors.current = []; setAside(null)
    setLive({ typed: 0, pasted: 0, deleted: 0, speed: 0 })
  }, [])

  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => { if (!stats.current.firstKeyAt) mutter('idle') }, 35000)
    return () => clearTimeout(timer)
  }, [armed, mutter])
  useEffect(() => {
    if (!aside) return
    const timer = setTimeout(() => setAside(null), 6000)
    return () => clearTimeout(timer)
  }, [aside])

  const onChange = useCallback((e: ChangeEvent<HTMLTextAreaElement>, previous: string) => {
    const now = performance.now(), s = stats.current
    const type = (e.nativeEvent as InputEvent).inputType ?? ''
    const delta = e.target.value.length - previous.length
    if (!s.firstKeyAt) s.firstKeyAt = now
    if (type.startsWith('insertFrom') || (!type && delta > 12)) {
      // Paste, drop, or text injected by a tool.
      const size = Math.max(delta, 0)
      s.pasted += size
      tremors.current.push({ t: now, kind: 'paste', size })
      if (size >= 20) mutter('paste')
    } else if (type.startsWith('delete') || delta < 0) {
      s.deleted++
      tremors.current.push({ t: now, kind: 'erase', size: Math.max(-delta, 1) })
      if (s.deleted >= 15) mutter('erase')
    } else if (delta > 0) {
      s.typed += delta
      tremors.current.push({ t: now, kind: 'key', size: delta })
    }
    if (tremors.current.length > 400) tremors.current.splice(0, 200)
    const speed = s.typed / Math.max((now - s.firstKeyAt) / 1000, 1)
    if (s.typed >= 60 && speed > 9) mutter('fast')
    setLive({ typed: s.typed, pasted: s.pasted, deleted: s.deleted, speed })
  }, [mutter])

  const snapshot = useCallback((): Telemetry => {
    const s = stats.current
    return { ms: Math.round(performance.now() - s.shownAt), typed: s.typed, pasted: s.pasted, deleted: s.deleted }
  }, [])

  return { tremors, live, aside, reset, onChange, snapshot }
}
