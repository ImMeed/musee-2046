import type { DefiEntry } from '../defis/registry'

export default function Hotspot({ defi, onOpen }: { defi: DefiEntry; onOpen: (id: DefiEntry['id']) => void }) {
  return (
    <button
      type="button"
      data-defi={defi.id}
      onClick={() => onOpen(defi.id)}
      style={{ left: `${defi.hotspot.x}%`, top: `${defi.hotspot.y}%` }}
      className="lit group absolute flex max-w-[40vw] -translate-x-1/2 -translate-y-1/2 items-center gap-3 border border-amber/40 bg-night-2/85 px-4 py-3 text-left font-mono text-xs tracking-[0.18em] text-bone uppercase sm:px-5 sm:text-sm"
    >
      <span
        aria-hidden="true"
        className="size-1.5 shrink-0 bg-amber-deep shadow-[0_0_8px_rgb(255_179_71/0.5)] transition-colors duration-150 ease-glide group-hover:bg-amber group-focus-visible:bg-amber"
      />
      {defi.label}
    </button>
  )
}
