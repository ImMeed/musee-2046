import { Link, useParams } from 'react-router'
import { useMuseum } from '../shared/museum'
import { Loading, Notice, Shell, focusRing } from './Shell'

export default function RoomPage() {
  const { roomId } = useParams()
  const { rooms, exhibits, seen } = useMuseum()

  if (rooms.length === 0) {
    return (
      <Shell>
        <Loading>Chargement de la salle…</Loading>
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
  const seenCount = inRoom.filter((e) => seen.has(e.id)).length

  return (
    <Shell>
      <p className="micro mb-6">
        Salle · {room.title} · {seenCount}/{inRoom.length} souvenirs retrouvés
      </p>
      <h1 className="headline text-6xl sm:text-8xl lg:text-9xl">{room.title}</h1>
      <p className="mt-6 mb-14 max-w-prose text-xl text-bone-dim">{room.theme}</p>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {inRoom.map((exhibit) => {
          const imagined = exhibit.kind !== 'real'
          return (
            <li key={exhibit.id}>
              <Link
                to={`/expo/${exhibit.id}`}
                className={`card lit flex h-full flex-col p-6 ${focusRing} ${seen.has(exhibit.id) ? '' : 'is-fading'}`}
              >
                {imagined && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-0.5 bg-future" />}
                <span className="flex items-start justify-between gap-3">
                  <span className="font-mono text-4xl leading-none tracking-tight sm:text-5xl">{exhibit.year}</span>
                  <span className={`tag shrink-0 ${imagined ? 'text-future' : 'text-bone-dim'}`}>
                    {imagined ? 'Imaginé' : 'Réel'}
                  </span>
                </span>
                <span className="headline mt-8 block text-2xl">{exhibit.title}</span>
                <span className="mt-3 block text-bone-dim">{exhibit.summary}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </Shell>
  )
}
