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
    <div className="fixed inset-0 z-20 flex justify-end bg-black/50">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={defi.label}
        tabIndex={-1}
        className="h-full w-full overflow-y-auto border-l border-stone-500 bg-stone-900 text-stone-100 shadow-2xl focus:outline-none md:w-[480px]"
      >
        <Suspense fallback={<p className="p-6 text-stone-200">Chargement…</p>}>
          <defi.Panel onClose={onClose} />
        </Suspense>
      </div>
    </div>
  )
}
