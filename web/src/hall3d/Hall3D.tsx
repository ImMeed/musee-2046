import { Canvas, useFrame } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import type { DefiEntry } from '../defis/registry'
import type { Exhibit, RoomId } from '../shared/types'
import HallScene from './HallScene'
import { GLIDE_MS, WIDE } from './camera'
import { qualityFrom } from './quality'
import { targetKey } from './targets'
import type { HallDefiId, HallTarget, HallWing } from './targets'

type Quality = 'high' | 'low'

interface Hall3DProps {
  defis: DefiEntry[]
  wings: HallWing[]
  highlights: Partial<Record<RoomId, Exhibit>>
  seen: ReadonlySet<string>
  /** The target whose drawer is open: the camera frames it, and glides back to the wide view when it is null. */
  focused: HallTarget | null
  /** Called once the camera has arrived; `el` is the overlay control standing for the target. */
  onOpen: (t: HallTarget, el: HTMLElement | null) => void
}

interface Control {
  target: HallTarget
  label: string
  exhibit?: Exhibit
}

function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const SAMPLE_SECONDS = 2

/** Times the first frames, then reports the quality the device can hold. */
function QualityProbe({ onDecide }: { onDecide: (q: Quality) => void }) {
  const samples = useRef<number[]>([])
  const elapsed = useRef(0)
  const done = useRef(false)
  useFrame((_, dt) => {
    if (done.current) return
    samples.current.push(dt * 1000)
    elapsed.current += dt
    if (elapsed.current < SAMPLE_SECONDS) return
    done.current = true
    onDecide(qualityFrom(samples.current))
  })
  return null
}

const isPlainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey

const CONTROL =
  'sr-only border border-amber bg-night-2 px-3 py-1.5 font-mono text-xs tracking-[0.2em] text-amber uppercase shadow-[0_0_24px_rgb(255_179_71/0.25)] focus:not-sr-only focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber'

export default function Hall3D({ defis, wings, highlights, seen, focused, onOpen }: Hall3DProps) {
  const [hovered, setHovered] = useState<string | null>(null)
  const [pending, setPending] = useState<HallTarget | null>(null)
  const focusedKey = focused && targetKey(focused)
  const [lastFocused, setLastFocused] = useState(focusedKey)
  const [reduced] = useState(prefersReducedMotion)
  // Frames under reduced motion are drawn on demand, so their timing says nothing about the device.
  const [measuring, setMeasuring] = useState(() => !reduced)
  const [quality, setQuality] = useState<Quality>('high')
  const controls = useRef(new Map<string, HTMLElement>())
  const timer = useRef<number | undefined>(undefined)

  if (focusedKey !== lastFocused) {
    setLastFocused(focusedKey)
    setPending(null)
  }

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const select = useCallback(
    (t: HallTarget) => {
      window.clearTimeout(timer.current)
      const key = targetKey(t)
      const el = controls.current.get(key) ?? null
      if (reduced || key === focusedKey) {
        onOpen(t, el)
        return
      }
      setPending(t)
      timer.current = window.setTimeout(() => onOpen(t, el), GLIDE_MS)
    },
    [reduced, focusedKey, onOpen],
  )

  const decide = useCallback((q: Quality) => {
    setQuality(q)
    setMeasuring(false)
  }, [])

  const hallDefis = useMemo(
    () => defis.filter((d): d is DefiEntry & { id: HallDefiId } => d.id !== 'musee'),
    [defis],
  )

  const sceneTargets = useMemo<HallTarget[]>(
    () => [
      ...wings.map((w): HallTarget => ({ kind: 'wing', room: w.room })),
      ...hallDefis.map((d): HallTarget => ({ kind: 'defi', id: d.id })),
    ],
    [wings, hallDefis],
  )

  const wingControls: Control[] = wings.map((w) => ({ target: { kind: 'wing', room: w.room }, label: w.title }))
  const highlightControls: Control[] = wings.flatMap((w) => {
    const exhibit = highlights[w.room]
    return exhibit
      ? [{ target: { kind: 'highlight', room: w.room, exhibitId: exhibit.id }, label: exhibit.title, exhibit }]
      : []
  })
  const defiControls: Control[] = hallDefis.map((d) => ({ target: { kind: 'defi', id: d.id }, label: d.label }))

  const lit = hovered ?? (pending && targetKey(pending))
  const caption = [...wingControls, ...highlightControls, ...defiControls].find((c) => targetKey(c.target) === lit)?.label

  const register = (key: string) => (el: HTMLElement | null) => {
    if (el) controls.current.set(key, el)
    else controls.current.delete(key)
  }

  const link = (c: Control, href: string) => {
    const key = targetKey(c.target)
    return (
      <li key={key}>
        <a
          href={href}
          ref={register(key)}
          onClick={(e) => {
            if (!isPlainClick(e)) return
            e.preventDefault()
            select(c.target)
          }}
          onFocus={() => setHovered(key)}
          onBlur={() => setHovered(null)}
          className={CONTROL}
        >
          {c.exhibit && (
            <span className="mr-2 text-bone-dim">
              {c.exhibit.year} · {c.exhibit.kind === 'real' ? 'Réel' : 'Imaginé'} ·
            </span>
          )}
          {c.label}
        </a>
      </li>
    )
  }

  return (
    <div className="absolute inset-0 bg-night" style={{ cursor: hovered ? 'pointer' : 'default' }}>
      <div aria-hidden="true" className="absolute inset-0">
        <Canvas
          frameloop={reduced ? 'demand' : 'always'}
          dpr={[1, 1.75]}
          camera={{ position: WIDE.position, fov: 42, near: 0.1, far: 40 }}
        >
          <HallScene
            targets={sceneTargets}
            highlights={highlights}
            seen={seen}
            active={lit}
            focused={pending ?? focused}
            reduced={reduced}
            quality={quality}
            onHover={setHovered}
            onSelect={select}
          />
          {measuring && <QualityProbe onDecide={decide} />}
        </Canvas>
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgb(10_15_28/0.8)_100%)]" />
        {caption && !focused && (
          <p className="pointer-events-none absolute inset-x-0 bottom-28 text-center font-mono text-xs tracking-[0.3em] text-amber uppercase [text-shadow:0_0_12px_rgb(255_179_71/0.6)]">
            {caption}
          </p>
        )}
      </div>
      <div role="group" aria-label="Objets du hall" className="absolute inset-x-0 bottom-16 z-10 px-4">
        <ul aria-label="Ailes" className="flex flex-wrap justify-center gap-2">
          {wingControls.map((c) => c.target.kind === 'wing' && link(c, `/salle/${c.target.room}`))}
        </ul>
        <ul aria-label="Pièces maîtresses" className="flex flex-wrap justify-center gap-2">
          {highlightControls.map((c) => c.target.kind === 'highlight' && link(c, `/expo/${c.target.exhibitId}`))}
        </ul>
        <ul aria-label="Défis" className="flex flex-wrap justify-center gap-2">
          {defiControls.map((c) => {
            const key = targetKey(c.target)
            return (
              <li key={key}>
                <button
                  type="button"
                  data-defi={c.target.kind === 'defi' ? c.target.id : undefined}
                  ref={register(key)}
                  onClick={() => select(c.target)}
                  onFocus={() => setHovered(key)}
                  onBlur={() => setHovered(null)}
                  className={CONTROL}
                >
                  {c.label}
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
