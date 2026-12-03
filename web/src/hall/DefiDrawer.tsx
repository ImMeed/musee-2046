import { Suspense, useEffect, useRef } from 'react'
import type { DefiEntry } from '../defis/registry'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'

export default function DefiDrawer({ defi, onClose }: { defi: DefiEntry; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    ref.current?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
        return
      }
      if (event.key !== 'Tab' || !ref.current) return
      const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
      if (items.length === 0) {
        event.preventDefault()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || active === ref.current)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      } else if (!ref.current.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div className="drawer-backdrop fixed inset-0 z-20 flex justify-end">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={defi.label}
        tabIndex={-1}
        className="drawer-panel flex h-full w-full flex-col border-l border-night-3 bg-night-2 text-bone shadow-[0_0_60px_rgb(10_15_28/0.8)] focus:outline-none md:w-[480px]"
      >
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-night-3 px-4 py-3 sm:px-6">
          <p className="micro truncate">Défi · {defi.label}</p>
          <button type="button" onClick={onClose} className="btn shrink-0 px-3 py-1.5">
            Fermer le défi
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Suspense fallback={<p className="micro p-6">Chargement…</p>}>
            <defi.Panel onClose={onClose} />
          </Suspense>
        </div>
      </div>
    </div>
  )
}
