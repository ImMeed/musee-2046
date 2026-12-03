import type { DefiEntry } from '../defis/registry'

export default function Hotspot({ defi, onOpen }: { defi: DefiEntry; onOpen: (id: DefiEntry['id']) => void }) {
  return (
    <button
      type="button"
      data-defi={defi.id}
      onClick={() => onOpen(defi.id)}
      style={{ left: `${defi.hotspot.x}%`, top: `${defi.hotspot.y}%` }}
      className="group absolute max-w-[40vw] -translate-x-1/2 -translate-y-1/2 rounded-lg border-2 border-stone-300 bg-stone-900/60 px-4 py-3 text-center text-sm font-medium text-stone-100 shadow-[0_0_0_rgba(252,211,77,0)] hover:border-amber-300 hover:bg-stone-800 hover:shadow-[0_0_28px_6px_rgba(252,211,77,0.45)] focus-visible:border-amber-300 focus-visible:bg-stone-800 focus-visible:shadow-[0_0_28px_6px_rgba(252,211,77,0.45)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white motion-safe:transition-shadow motion-safe:hover:animate-pulse motion-safe:focus-visible:animate-pulse sm:px-6 sm:text-base"
    >
      {defi.label}
    </button>
  )
}
