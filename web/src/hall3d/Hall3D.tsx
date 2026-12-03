import { Canvas } from '@react-three/fiber'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { DefiEntry, DefiId } from '../defis/registry'
import HallScene from './HallScene'
import { GLIDE_MS, WIDE } from './camera'
import { ALL_TARGETS } from './targets'
import type { HallTarget } from './targets'

const SCENE_TARGETS = ALL_TARGETS.filter((t) => t.kind !== 'highlight')
const NO_HIGHLIGHTS = {}
const NOTHING_SEEN: ReadonlySet<string> = new Set()

const defiTarget = (id: DefiId | null): HallTarget | null => (id && id !== 'musee' ? { kind: 'defi', id } : null)
const defiOfKey = (key: string | null) => (key?.startsWith('defi:') ? (key.slice(5) as DefiId) : null)

interface Hall3DProps {
  defis: DefiEntry[]
  /** The défi whose drawer is open: the camera frames it, and glides back to the wide view when it is null. */
  focused: DefiId | null
  onOpen: (id: DefiId, el: HTMLElement | null) => void
}

function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export default function Hall3D({ defis, focused, onOpen }: Hall3DProps) {
  const [hovered, setHovered] = useState<DefiId | null>(null)
  const [pending, setPending] = useState<DefiId | null>(null)
  const [lastFocused, setLastFocused] = useState(focused)
  const [reduced] = useState(prefersReducedMotion)
  const buttons = useRef(new Map<DefiId, HTMLButtonElement>())
  const timer = useRef<number | undefined>(undefined)

  if (focused !== lastFocused) {
    setLastFocused(focused)
    setPending(null)
  }

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const select = useCallback(
    (id: DefiId) => {
      window.clearTimeout(timer.current)
      const el = buttons.current.get(id) ?? null
      if (reduced || id === focused) {
        onOpen(id, el)
        return
      }
      setPending(id)
      timer.current = window.setTimeout(() => onOpen(id, el), GLIDE_MS)
    },
    [reduced, focused, onOpen],
  )

  const lit = hovered ?? pending
  const caption = defis.find((d) => d.id === lit)?.label

  return (
    <div className="absolute inset-0 bg-night" style={{ cursor: hovered ? 'pointer' : 'default' }}>
      <div aria-hidden="true" className="absolute inset-0">
        <Canvas
          frameloop={reduced ? 'demand' : 'always'}
          dpr={[1, 1.75]}
          camera={{ position: WIDE.position, fov: 42, near: 0.1, far: 40 }}
        >
          <HallScene
            targets={SCENE_TARGETS}
            highlights={NO_HIGHLIGHTS}
            seen={NOTHING_SEEN}
            active={lit && `defi:${lit}`}
            focused={defiTarget(pending ?? focused)}
            reduced={reduced}
            quality="high"
            onHover={(key) => setHovered(defiOfKey(key))}
            onSelect={(t) => {
              if (t.kind === 'defi') select(t.id)
            }}
          />
        </Canvas>
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgb(10_15_28/0.8)_100%)]" />
        {caption && !focused && (
          <p className="pointer-events-none absolute inset-x-0 bottom-28 text-center font-mono text-xs tracking-[0.3em] text-amber uppercase [text-shadow:0_0_12px_rgb(255_179_71/0.6)]">
            {caption}
          </p>
        )}
      </div>
      <div
        role="group"
        aria-label="Objets du hall"
        className="absolute inset-x-0 bottom-16 z-10 flex flex-wrap justify-center gap-2 px-4"
      >
        {defis.map((defi) => (
          <button
            key={defi.id}
            type="button"
            data-defi={defi.id}
            ref={(el) => {
              if (el) buttons.current.set(defi.id, el)
              else buttons.current.delete(defi.id)
            }}
            onClick={() => select(defi.id)}
            onFocus={() => setHovered(defi.id)}
            onBlur={() => setHovered(null)}
            className="sr-only border border-amber bg-night-2 px-3 py-1.5 font-mono text-xs tracking-[0.2em] text-amber uppercase shadow-[0_0_24px_rgb(255_179_71/0.25)] focus:not-sr-only focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber"
          >
            {defi.label}
          </button>
        ))}
      </div>
    </div>
  )
}
