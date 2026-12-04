import { dismissSolarNotification, useSolarState } from '../shared/solarPresence'

/** Annonces d'arrivée et de départ des planètes visiteuses, en haut au centre, au-dessus du hall. */
export default function SolarNotifications() {
  const { notifications } = useSolarState()
  if (notifications.length === 0) return null
  return (
    <div className="pointer-events-none fixed top-5 left-1/2 z-40 flex w-[min(92vw,26rem)] -translate-x-1/2 flex-col gap-2">
      {notifications.map((notification) => {
        const joined = notification.kind === 'join'
        return (
          <div
            key={notification.id}
            role="status"
            aria-live="polite"
            className="solar-toast glass pointer-events-auto flex items-start gap-3 px-4 py-3"
            data-kind={notification.kind}
          >
            <span
              aria-hidden="true"
              className="mt-1.5 size-3 shrink-0 rounded-full"
              style={{
                background: notification.color,
                boxShadow: `0 0 12px 2px ${notification.duplicate ? '#ffb347' : notification.color}`,
              }}
            />
            <div className="min-w-0 flex-1">
              <p className="micro">
                {joined ? 'Arrivée' : 'Départ'} · Système solaire{notification.simulated ? ' · simulation' : ''}
              </p>
              <p className="mt-1 text-sm text-bone">
                <span className="font-future font-semibold tracking-wide">{notification.planetName}</span>{' '}
                {joined ? 'a rejoint le système solaire' : 'a quitté le système solaire'}
                {notification.self && <span className="ml-2 text-xs text-future">(vous)</span>}
                {notification.duplicate && (
                  <span className="micro ml-2 inline-block border border-amber px-1.5 py-0.5 text-amber">Doublon</span>
                )}
              </p>
            </div>
            <button
              type="button"
              aria-label="Fermer la notification"
              onClick={() => dismissSolarNotification(notification.id)}
              className="-mt-1 -mr-1 shrink-0 px-2 py-1 text-bone-dim transition-colors hover:text-amber"
            >
              ×
            </button>
          </div>
        )
      })}
    </div>
  )
}
