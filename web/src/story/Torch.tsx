import { useEffect, useRef, useState } from 'react'
import { LIGHTS_KEY, readStorage, writeStorage } from './storage'
import { useCoarsePointer, useReducedMotion } from './useMediaQuery'

const MASK =
  'radial-gradient(circle at var(--torch-x, 50%) var(--torch-y, 40%), transparent 0, transparent 7rem, #000 24rem)'

export default function Torch() {
  const reduced = useReducedMotion()
  const coarse = useCoarsePointer()
  const [lightsOn, setLightsOn] = useState(() => readStorage(LIGHTS_KEY) === 'on')
  const overlay = useRef<HTMLDivElement>(null)
  const dim = !lightsOn && !reduced && !coarse

  useEffect(() => {
    if (!dim) return
    let frame = 0
    let x = 0
    let y = 0
    const paint = () => {
      frame = 0
      overlay.current?.style.setProperty('--torch-x', `${x}px`)
      overlay.current?.style.setProperty('--torch-y', `${y}px`)
    }
    const onMove = (event: PointerEvent) => {
      x = event.clientX
      y = event.clientY
      if (!frame) frame = requestAnimationFrame(paint)
    }
    window.addEventListener('pointermove', onMove)
    return () => {
      window.removeEventListener('pointermove', onMove)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [dim])

  if (reduced || coarse) return null

  const toggle = () => {
    const next = !lightsOn
    setLightsOn(next)
    writeStorage(LIGHTS_KEY, next ? 'on' : 'off')
  }

  return (
    <>
      {dim && (
        <div
          ref={overlay}
          data-testid="torch-overlay"
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-5 bg-night/55"
          style={{ maskImage: MASK, WebkitMaskImage: MASK }}
        />
      )}
      <button
        type="button"
        aria-pressed={lightsOn}
        onClick={toggle}
        className="fixed top-4 left-4 z-10 border border-night-3 bg-night-2 px-3 py-1.5 font-mono text-xs uppercase tracking-widest text-bone transition-colors duration-200 hover:border-amber hover:text-amber focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber"
      >
        {lightsOn ? 'Éteindre la lumière' : 'Allumer la lumière'}
      </button>
    </>
  )
}
