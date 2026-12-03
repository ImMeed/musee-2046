import { useMuseum } from '../../shared/museum'

export default function Panel({ onClose }: { onClose: () => void }) {
  const { rooms, exhibits } = useMuseum()
  const origin = window.location.origin
  const room = [...rooms].sort((a, b) => a.order - b.order)[0]?.id ?? '<salle>'
  const exhibit = exhibits.find((e) => e.room === room)?.id ?? exhibits[0]?.id ?? '<expo>'

  const commands = [
    { note: "l'accueil, en texte", cmd: `curl -sL ${origin}` },
    { note: 'les salles et leur état', cmd: `curl -sL ${origin}/salles` },
    { note: "les expos d'une salle", cmd: `curl -sL ${origin}/salle/${room}` },
    { note: 'une expo en détail', cmd: `curl -sL ${origin}/expo/${exhibit}` },
    { note: 'rallumer une salle', cmd: `curl -X POST ${origin}/api/rooms/${room}/light` },
  ]

  return (
    <section aria-labelledby="terminal-title" className="flex h-full flex-col gap-6 p-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="micro mb-3">curl-moi ça · Version texte</p>
          <h2 id="terminal-title" className="headline text-5xl">
            Le terminal
          </h2>
        </div>
      </header>
      <p className="text-bone-dim">
        Le musée existe aussi sans écran : ouvrez un terminal et copiez une de ces commandes.
      </p>
      <div className="crt p-5 text-sm leading-relaxed">
        <p className="crt-dim mb-4 text-xs tracking-[0.18em] uppercase">Musée 2046 · tty0 · 80 col</p>
        <ul className="space-y-4">
          {commands.map(({ note, cmd }) => (
            <li key={cmd}>
              <p className="crt-dim"># {note}</p>
              <p className="break-all">
                <span aria-hidden="true">$ </span>
                <code>{cmd}</code>
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-4">
          <span aria-hidden="true">$ </span>
          <span aria-hidden="true" className="crt-cursor" />
        </p>
      </div>
      <button type="button" onClick={onClose} className="btn mt-auto self-start">
        Fermer
      </button>
    </section>
  )
}
