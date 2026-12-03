import { Link } from 'react-router'
import { useMuseum } from '../shared/museum'
import { Loading, Shell, focusRing } from './Shell'

const roomNumber = (index: number) => String(index + 1).padStart(2, '0')

export default function RoomsPage() {
  const { rooms, exhibits } = useMuseum()
  const ordered = [...rooms].sort((a, b) => a.order - b.order)

  return (
    <Shell>
      <p className="micro mb-6">Musée 2046 · Plan des salles</p>
      <h1 className="headline mb-14 text-6xl sm:text-8xl lg:text-9xl">Les salles</h1>
      {rooms.length === 0 ? (
        <Loading>Chargement des salles…</Loading>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ordered.map((room, index) => {
            const count = exhibits.filter((e) => e.room === room.id).length
            return (
              <li key={room.id}>
                <Link
                  to={`/salle/${room.id}`}
                  className={`card lit flex h-full min-h-56 flex-col p-6 ${focusRing}`}
                >
                  <span className="micro">Salle {roomNumber(index)}</span>
                  <span className="headline mt-10 block text-4xl">{room.title}</span>
                  <span className="mt-3 block text-bone-dim">{room.theme}</span>
                  <span className="micro mt-auto block pt-8">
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
