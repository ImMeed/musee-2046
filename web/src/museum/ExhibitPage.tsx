import { useEffect } from 'react'
import { Link, useParams } from 'react-router'
import { useMuseum } from '../shared/museum'
import { Notice, Shell, focusRing } from './Shell'

export default function ExhibitPage() {
  const { exhibitId } = useParams()
  const { rooms, exhibits, markSeen } = useMuseum()
  const exhibit = exhibits.find((e) => e.id === exhibitId)

  useEffect(() => {
    if (exhibit) markSeen(exhibit.id)
  }, [exhibit, markSeen])

  if (!exhibit) {
    return (
      <Shell>
        {rooms.length === 0 ? (
          <p className="text-stone-200">Chargement du souvenir…</p>
        ) : (
          <Notice title="Souvenir perdu">
            Ce souvenir du futur s'est effacé. Il n'a jamais existé, ou personne ne l'a encore retrouvé.
          </Notice>
        )}
      </Shell>
    )
  }

  const room = rooms.find((r) => r.id === exhibit.room)

  return (
    <Shell>
      <article>
        <Link
          to={`/salle/${exhibit.room}`}
          className={`text-sm underline underline-offset-4 hover:text-amber-300 ${focusRing}`}
        >
          ← Retour à la salle{room ? ` ${room.title}` : ''}
        </Link>
        <p className="mt-6 text-sm text-stone-300">
          <span>{exhibit.year}</span> · {exhibit.kind === 'real' ? 'Réel' : 'Imaginé'}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">{exhibit.title}</h1>
        <p className="mt-3 text-lg text-stone-200">{exhibit.summary}</p>
        {exhibit.image && (
          <img src={exhibit.image} alt={exhibit.title} className="mt-6 max-h-96 w-full rounded object-cover" />
        )}
        <div className="mt-6 space-y-4 leading-relaxed text-stone-100">
          {exhibit.body.split('\n\n').map((paragraph, i) => (
            <p key={i}>{paragraph}</p>
          ))}
        </div>
        {exhibit.sources.length > 0 && (
          <section className="mt-8" aria-labelledby="sources-title">
            <h2 id="sources-title" className="mb-2 text-lg font-semibold">
              Sources
            </h2>
            <ul className="list-disc space-y-1 pl-5">
              {exhibit.sources.map((url) => (
                <li key={url}>
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`break-all text-amber-300 underline underline-offset-4 ${focusRing}`}
                  >
                    {url}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>
    </Shell>
  )
}
