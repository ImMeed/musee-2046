import type { DefiEntry } from '../defis/registry'

interface HotspotProps {
  defi: DefiEntry
  onOpen: (id: DefiEntry['id'], el: HTMLElement) => void
}

export default function Hotspot({ defi, onOpen }: HotspotProps) {
  return (
    <button
      type="button"
      data-defi={defi.id}
      onClick={(e) => onOpen(defi.id, e.currentTarget)}
      className="lit group flex w-full items-center justify-center gap-3 border border-amber/40 bg-night-2/85 px-4 py-3 text-left font-mono text-xs tracking-[0.18em] text-bone uppercase sm:px-5 sm:text-sm"
    >
      <span
        aria-hidden="true"
        className="size-1.5 shrink-0 bg-amber-deep shadow-[0_0_8px_rgb(255_179_71/0.5)] transition-colors duration-150 ease-glide group-hover:bg-amber group-focus-visible:bg-amber"
      />
      {defi.label}
    </button>
  )
}
