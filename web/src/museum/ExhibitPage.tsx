import { useEffect } from 'react'
import { Link, useParams } from 'react-router'
import { useMuseum } from '../shared/museum'
import { Loading, Notice, Shell, focusRing } from './Shell'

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
          <Loading>Chargement du souvenir…</Loading>
        ) : (
          <Notice title="Souvenir perdu">
            Ce souvenir du futur s'est effacé. Il n'a jamais existé, ou personne ne l'a encore retrouvé.
          </Notice>
        )}
      </Shell>
    )
  }

  const room = rooms.find((r) => r.id === exhibit.room)
  const imagined = exhibit.kind !== 'real'

  return (
    <Shell>
      <article>
        <Link to={`/salle/${exhibit.room}`} className={`nav-link ${focusRing}`}>
          ← Retour à la salle{room ? ` ${room.title}` : ''}
        </Link>
        <p className="micro mt-12 flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className={imagined ? 'text-future' : 'text-bone'}>{exhibit.year}</span>
          <span aria-hidden="true">·</span>
          <span className={`tag ${imagined ? 'text-future' : 'text-bone-dim'}`}>{imagined ? 'Imaginé' : 'Réel'}</span>
          {room && (
            <>
              <span aria-hidden="true">·</span>
              <span>Salle {room.title}</span>
            </>
          )}
        </p>
        <h1 className="headline mt-6 text-5xl sm:text-7xl lg:text-8xl">{exhibit.title}</h1>
        {imagined && <div aria-hidden="true" className="mt-8 h-0.5 w-24 bg-future" />}
        <p className="mt-10 max-w-3xl text-2xl leading-snug text-bone sm:text-3xl">{exhibit.summary}</p>
        {exhibit.image && (
          <img
            src={exhibit.image}
            alt={exhibit.title}
            className="mt-12 max-h-[32rem] w-full border border-night-3 object-cover"
          />
        )}
        <div className="mt-12 max-w-prose space-y-5 text-lg leading-relaxed text-bone-dim">
          {exhibit.body.split('\n\n').map((paragraph, i) => (
            <p key={i}>{paragraph}</p>
          ))}
        </div>
        {exhibit.sources.length > 0 && (
          <section className="mt-16 max-w-prose border-t border-night-3 pt-6" aria-labelledby="sources-title">
            <h2 id="sources-title" className="micro mb-4">
              Sources
            </h2>
            <ol className="list-decimal space-y-2 pl-8 font-mono text-sm marker:text-memory">
              {exhibit.sources.map((url) => (
                <li key={url}>
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`text-link break-all ${focusRing}`}
                  >
                    {url}
                  </a>
                </li>
              ))}
            </ol>
          </section>
        )}
      </article>
    </Shell>
  )
}
