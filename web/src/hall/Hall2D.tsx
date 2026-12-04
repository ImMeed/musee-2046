import { Link } from 'react-router'
import type { DefiEntry } from '../defis/registry'
import type { HallDefiId, HallTarget, HallWing } from '../hall3d/targets'
import type { Exhibit, RoomId } from '../shared/types'
import Hotspot from './Hotspot'

interface Hall2DProps {
  defis: DefiEntry[]
  wings: HallWing[]
  highlights: Partial<Record<RoomId, Exhibit>>
  seen: ReadonlySet<string>
  onOpen: (t: HallTarget, el: HTMLElement | null) => void
}

/** Same plan as the 3D fan: each object stands between two neighbouring wings, the sentinel under the pyramid. */
const BETWEEN_WINGS: { id: Exclude<HallDefiId, 'guard'>; slot: string }[] = [
  { id: 'docagent', slot: 'md:col-start-2' },
  { id: 'visitors', slot: 'md:col-start-4' },
  { id: 'halloffame', slot: 'md:col-start-6' },
  { id: 'terminal', slot: 'md:col-start-8' },
]

function Arch() {
  return (
    <svg aria-hidden="true" viewBox="0 0 40 48" className="h-12 w-10 text-amber-deep transition-colors duration-200 ease-glide group-hover:text-amber group-focus-visible:text-amber">
      <path d="M5 48V20a15 15 0 0 1 30 0v28" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M11 48V21a9 9 0 0 1 18 0v27Z" fill="currentColor" opacity="0.25" />
    </svg>
  )
}

function Pyramid() {
  return (
    <svg aria-hidden="true" viewBox="0 0 200 100" className="mx-auto w-full max-w-xs text-amber-deep">
      <g fill="none" stroke="currentColor" strokeWidth="1">
        <path d="M100 4 196 96H4Z" />
        <path d="M100 4v92M52 50h96M28 73h144M100 4 52 96M100 4l48 92" opacity="0.45" />
      </g>
    </svg>
  )
}

function HighlightCard({ exhibit, seen }: { exhibit: Exhibit; seen: boolean }) {
  const imagined = exhibit.kind === 'imagined'
  return (
    <Link
      to={`/expo/${exhibit.id}`}
      className={`lit block border px-3 py-2 ${
        seen ? 'border-night-3 bg-night-2/85 text-bone' : 'border-dashed border-memory/60 bg-night/60 text-memory'
      } ${imagined ? 'border-l-2 border-l-future' : ''}`}
    >
      <span className={`micro block ${imagined ? 'text-future' : ''}`}>
        {exhibit.year} · {imagined ? 'Imaginé' : 'Réel'}
      </span>
      <span className="mt-1 block text-sm leading-snug">{exhibit.title}</span>
    </Link>
  )
}

/** Flat floor plan of the pyramid hall, for devices without WebGL or visitors who chose the 2D view. */
export default function Hall2D({ defis, wings, highlights, seen, onOpen }: Hall2DProps) {
  const byId = new Map(defis.map((d) => [d.id, d]))
  const guard = byId.get('guard')
  const openDefi = (id: DefiEntry['id'], el: HTMLElement) => {
    if (id !== 'musee') onOpen({ kind: 'defi', id }, el)
  }

  return (
    <div className="hall-bg absolute inset-0 overflow-y-auto">
      <div
        role="group"
        aria-label="Plan du hall"
        className="mx-auto grid max-w-6xl grid-cols-2 gap-3 px-6 pt-64 pb-32 sm:px-10 md:grid-cols-10 md:gap-4"
      >
        {wings.map((wing) => {
          const exhibit = highlights[wing.room]
          return (
            <div key={wing.room} className="flex flex-col gap-2 md:col-span-2 md:row-start-1">
              <Link
                to={`/salle/${wing.room}`}
                className="lit group flex flex-col items-center gap-2 border border-night-3 bg-night-2/85 px-3 pt-5 pb-3 text-bone"
              >
                <Arch />
                <span aria-hidden="true" className="micro">
                  Aile
                </span>
                <span className="font-display text-xl leading-none font-bold tracking-tight">{wing.title}</span>
              </Link>
              {exhibit && <HighlightCard exhibit={exhibit} seen={seen.has(exhibit.id)} />}
            </div>
          )
        })}
        {BETWEEN_WINGS.map(({ id, slot }) => {
          const defi = byId.get(id)
          return (
            defi && (
              <div key={id} className={`md:col-span-2 md:row-start-2 ${slot}`}>
                <Hotspot defi={defi} onOpen={openDefi} />
              </div>
            )
          )
        })}
        {guard && (
          <div className="col-span-2 flex flex-col items-center gap-3 md:col-span-4 md:col-start-4 md:row-start-3">
            <Pyramid />
            <Hotspot defi={guard} onOpen={openDefi} />
          </div>
        )}
      </div>
    </div>
  )
}
