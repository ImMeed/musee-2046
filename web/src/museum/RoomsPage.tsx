import { Link } from 'react-router'
import { useMuseum } from '../shared/museum'
import { Shell, focusRing } from './Shell'

export default function RoomsPage() {
  const { rooms, exhibits } = useMuseum()
  const ordered = [...rooms].sort((a, b) => a.order - b.order)

  return (
    <Shell>
      <h1 className="mb-6 text-3xl font-semibold tracking-tight">Les salles</h1>
      {rooms.length === 0 ? (
        <p className="text-stone-200">Chargement des salles…</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {ordered.map((room) => {
            const count = exhibits.filter((e) => e.room === room.id).length
            return (
              <li key={room.id}>
                <Link
                  to={`/salle/${room.id}`}
                  className={`block h-full rounded border border-stone-500 bg-stone-800 p-5 hover:border-amber-300 ${focusRing}`}
                >
                  <span className="block text-xl font-semibold">{room.title}</span>
                  <span className="mt-1 block text-stone-200">{room.theme}</span>
                  <span className="mt-3 block text-sm text-stone-300">
                    {count} {count > 1 ? 'objets exposés' : 'objet exposé'}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Shell>
  )
}
