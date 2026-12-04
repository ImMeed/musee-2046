import { loadLastPlanetReviewId, loadPlanetDecision } from '../p2p/planetDetective'
import { openPlanetDetective, useSolarState, useSolarVisitors } from '../shared/solarPresence'

const planets = (count: number) => `${count} ${count > 1 ? 'planètes' : 'planète'}`

function hasSavedArchive(): boolean {
  return loadLastPlanetReviewId() !== null || loadPlanetDecision() !== null
}

/** Compteur des planètes visiteuses en haut à gauche du hall, avec l'accès au contrôle Data Detective. */
export default function SolarHud() {
  const visitors = useSolarVisitors()
  const { detectiveOpen } = useSolarState()
  if (visitors.length === 0 && !detectiveOpen && !hasSavedArchive()) return null

  const self = visitors.find((visitor) => visitor.self)
  const duplicates = visitors.filter((visitor) => visitor.duplicate)
  const unresolved = duplicates.filter((visitor) => !visitor.resolved).length
  const corrected = visitors.length - (duplicates.length - unresolved)

  return (
    <aside
      aria-label="Planètes en orbite"
      className="glass fixed top-5 left-4 z-20 flex max-w-[min(88vw,20rem)] flex-col gap-2 px-4 py-3 sm:left-6"
    >
      <p className="micro">Système solaire · visiteurs</p>
      <p className="font-future text-lg leading-tight text-bone">
        {corrected === visitors.length ? (
          planets(visitors.length)
        ) : (
          <>
            {visitors.length} → <span className="text-future">{planets(corrected)}</span>
          </>
        )}{' '}
        en orbite
      </p>
      {self && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-bone-dim">
          <span
            aria-hidden="true"
            className="size-2.5 rounded-full ring-2 ring-future/75"
            style={{ background: self.appearance.color, boxShadow: `0 0 8px ${self.appearance.color}` }}
          />
          <span>
            Votre planète : <span className="font-future text-bone">{self.planetName}</span>
          </span>
          <span className="micro border border-future/60 bg-future/15 px-1.5 py-0.5 text-[0.65rem] leading-none text-future">
            Vous
          </span>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {unresolved > 0 && (
          <span className="micro border border-amber px-2 py-1 text-amber shadow-[0_0_14px_rgb(255_179_71/0.35)]">
            {unresolved} {unresolved > 1 ? 'doublons' : 'doublon'}
          </span>
        )}
        <button
          type="button"
          onClick={openPlanetDetective}
          aria-label="Ouvrir le contrôle Data Detective des planètes"
          className="btn px-3 py-1.5"
        >
          Contrôler
        </button>
      </div>
    </aside>
  )
}
