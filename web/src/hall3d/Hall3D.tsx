import { Canvas } from '@react-three/fiber'
import { useCallback, useRef, useState } from 'react'
import type { DefiEntry, DefiId } from '../defis/registry'
import HallScene from './HallScene'

interface Hall3DProps {
  defis: DefiEntry[]
  onOpen: (id: DefiId, el: HTMLElement | null) => void
}

function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export default function Hall3D({ defis, onOpen }: Hall3DProps) {
  const [active, setActive] = useState<string | null>(null)
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const [reduced] = useState(prefersReducedMotion)

  const select = useCallback(
    (id: string) => {
      const defi = defis.find((d) => d.id === id)
      if (defi) onOpen(defi.id, buttons.current.get(id) ?? null)
    },
    [defis, onOpen],
  )

  return (
    <div className="absolute inset-0" style={{ cursor: active ? 'pointer' : 'default' }}>
      <div aria-hidden="true" className="absolute inset-0">
        <Canvas
          frameloop={reduced ? 'demand' : 'always'}
          camera={{ position: [0, 1.7, 7.5], fov: 50 }}
          onCreated={({ camera }) => camera.lookAt(0, 1.5, -2)}
        >
          <HallScene
            ids={defis.map((d) => d.id)}
            active={active}
            drift={!reduced}
            onHover={setActive}
            onSelect={select}
          />
        </Canvas>
      </div>
      <div role="group" aria-label="Objets du hall" className="absolute inset-x-0 bottom-16 z-10 flex flex-wrap justify-center gap-2 px-4">
        {defis.map((defi) => (
          <button
            key={defi.id}
            type="button"
            data-defi={defi.id}
            ref={(el) => {
              if (el) buttons.current.set(defi.id, el)
              else buttons.current.delete(defi.id)
            }}
            onClick={(e) => onOpen(defi.id, e.currentTarget)}
            onFocus={() => setActive(defi.id)}
            onBlur={() => setActive(null)}
            className="sr-only rounded border border-amber-200 bg-slate-900 px-3 py-1.5 text-amber-100 focus:not-sr-only focus:outline-2 focus:outline-amber-200"
          >
            {defi.label}
          </button>
        ))}
      </div>
    </div>
  )
}
