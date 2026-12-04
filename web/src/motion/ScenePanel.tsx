import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { focusRing } from '../museum/Shell'

interface ScenePanelProps {
  /** Id of the heading inside `children` that names the panel. */
  titleId: string
  /** Changes when the panel shows something else, so focus moves to it again. */
  subject: string
  bottom: boolean
  meta: ReactNode
  onClose: () => void
  children: ReactNode
}

/**
 * Information beside a 3D scene: a side column on wide screens, a bottom sheet on narrow ones. Non-modal, so the
 * scene stays visible and scrollable; Esc, the close button or scrolling are handled by the page.
 */
export default function ScenePanel({ titleId, subject, bottom, meta, onClose, children }: ScenePanelProps) {
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => close.current?.focus({ preventScroll: true }), [subject])

  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      className={`fixed z-30 flex flex-col border-white/10 bg-[#0d1014]/92 text-bone shadow-2xl backdrop-blur-md ${
        bottom
          ? 'inset-x-0 bottom-0 max-h-[46svh] border-t'
          : 'top-0 right-0 bottom-0 w-[min(26rem,34vw)] min-w-80 border-l'
      }`}
    >
      <div className="flex items-start justify-between gap-4 px-6 pt-6">
        {meta}
        <button
          ref={close}
          type="button"
          onClick={onClose}
          className={`-mt-1 shrink-0 border border-white/15 px-3 py-1.5 font-mono text-xs tracking-[0.18em] text-bone uppercase hover:border-bone ${focusRing}`}
        >
          Fermer <span className="text-bone-dim">· Échap</span>
        </button>
      </div>
      <div className="overflow-y-auto px-6 pt-3 pb-6">{children}</div>
    </aside>
  )
}
