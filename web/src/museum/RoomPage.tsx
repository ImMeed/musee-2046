import { Link, useParams } from 'react-router'
import { useMuseum } from '../shared/museum'
import { Notice, Shell, focusRing } from './Shell'

export default function RoomPage() {
  const { roomId } = useParams()
  const { rooms, exhibits, seen } = useMuseum()

  if (rooms.length === 0) {
    return (
      <Shell>
        <p className="text-stone-200">Chargement de la salle…</p>
      </Shell>
    )
  }

  const room = rooms.find((r) => r.id === roomId)
  if (!room) {
    return (
      <Shell>
        <Notice title="Salle introuvable">Cette salle n'existe pas (encore).</Notice>
      </Shell>
    )
  }

  const inRoom = exhibits.filter((e) => e.room === room.id).sort((a, b) => a.year - b.year)

  return (
    <Shell>
      <h1 className="text-3xl font-semibold tracking-tight">{room.title}</h1>
      <p className="mb-6 mt-1 text-stone-200">{room.theme}</p>
      <ul className="grid gap-4">
        {inRoom.map((exhibit) => (
          <li key={exhibit.id}>
            <Link
              to={`/expo/${exhibit.id}`}
              className={`block rounded border p-5 hover:border-amber-300 ${focusRing} ${
                seen.has(exhibit.id) ? 'border-stone-500 bg-stone-800' : 'is-fading'
              }`}
            >
              <span className="block text-sm text-stone-300">
                {exhibit.year} · {exhibit.kind === 'real' ? 'Réel' : 'Imaginé'}
              </span>
              <span className="block text-xl font-semibold">{exhibit.title}</span>
              <span className="mt-1 block text-stone-200">{exhibit.summary}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Shell>
  )
}
