import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { Identity, Wall, WallView } from '../../p2p'
import { loadLastPlanetReviewId, loadPlanetDecision } from '../../p2p/planetDetective'
import { getPlanetAppearance, resolveVisitorPlanetName } from '../../p2p/planets'
import { isP2PSupported } from '../../p2p/support'
import { LIMITS } from '../../p2p/validation'
import { openPlanetDetective, useSolarState, useSolarVisitors } from '../../shared/solarPresence'

/** Salles du mur. « hall » est réservé à la présence des planètes. */
const WALL_ROOMS = [
  { id: 'accueil', label: 'Accueil' },
  { id: 'sante', label: 'Santé' },
  { id: 'espace', label: 'Espace' },
  { id: 'numerique', label: 'Numérique' },
  { id: 'climat', label: 'Climat' },
  { id: 'societe', label: 'Société' },
] as const

const EXPORT_FILE = 'musee-2046-mes-donnees.json'
const CHAT_SHOWN = 50

const CONNECTION_LABELS: Record<WallView['connection']['state'], string> = {
  connecting: 'Connexion au réseau pair-à-pair…',
  searching: 'Recherche d’autres visiteurs…',
  'no-peers': 'Aucun autre visiteur connecté pour l’instant',
  connected: 'Connecté en pair-à-pair',
  offline: 'Hors ligne : vos écrits restent sur cet appareil',
  closed: 'Salle fermée',
}

const PERSISTENCE_LABELS: Record<WallView['connection']['persistence'], string> = {
  pending: 'Lecture du stockage local…',
  indexeddb: 'Enregistré dans IndexedDB, sur cet appareil',
  memory: 'En mémoire seulement : perdu à la fermeture de l’onglet',
}

const when = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' })

type P2PModule = typeof import('../../p2p')

const shortKey = (key: string) => (key.length > 18 ? `${key.slice(0, 16)}…` : key)

function download(data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = EXPORT_FILE
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

/** Mur des visiteurs : souvenirs signés et discussion en direct, de pair à pair, sans serveur. */
export default function Panel({ onClose }: { onClose: () => void }) {
  const [supported] = useState(isP2PSupported)
  const [roomId, setRoomId] = useState<string>(WALL_ROOMS[0].id)
  const [identity, setIdentity] = useState<Identity | null>(null)
  const [wall, setWall] = useState<Wall | null>(null)
  const [view, setView] = useState<WallView | null>(null)
  const [openError, setOpenError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [memory, setMemory] = useState('')
  const [chat, setChat] = useState('')
  const [fallbackPlanet] = useState(() => resolveVisitorPlanetName())
  const p2p = useRef<P2PModule | null>(null)
  const identityRef = useRef<Identity | null>(null)
  const visitors = useSolarVisitors()
  const { p2pState } = useSolarState()
  const ids = { room: useId(), memory: useId(), chat: useId() }

  const self = visitors.find((visitor) => visitor.self)
  const planetName = self?.planetName ?? fallbackPlanet
  const color = getPlanetAppearance(planetName).color

  useEffect(() => {
    if (!supported) return
    let cancelled = false
    let opened: Wall | undefined
    let unsubscribe: (() => void) | undefined
    void (async () => {
      try {
        const module = p2p.current ?? (await import('../../p2p'))
        p2p.current = module
        const mine = identityRef.current ?? (await module.loadOrCreateIdentity())
        identityRef.current = mine
        if (cancelled) return
        setIdentity(mine)
        opened = await module.openWall(roomId, { identity: mine })
        if (cancelled) {
          void opened.close().catch(() => {})
          return
        }
        setWall(opened)
        setView(opened.getView())
        unsubscribe = opened.subscribe(setView)
      } catch {
        if (!cancelled) setOpenError('Le mur n’a pas pu s’ouvrir sur cet appareil.')
      }
    })()
    return () => {
      cancelled = true
      unsubscribe?.()
      void opened?.close().catch(() => {})
    }
  }, [roomId, supported])

  const changeRoom = (next: string) => {
    if (next === roomId) return
    setWall(null)
    setView(null)
    setOpenError(null)
    setActionError(null)
    setRoomId(next)
  }

  const run = async (action: () => Promise<void>) => {
    setActionError(null)
    try {
      await action()
      return true
    } catch (error) {
      const WallError = p2p.current?.WallError
      setActionError(WallError && error instanceof WallError ? error.message : 'Action impossible pour le moment.')
      return false
    }
  }

  const submitMemory = async (event: FormEvent) => {
    event.preventDefault()
    if (!wall || memory.trim() === '') return
    if (await run(() => wall.addMemory(memory.trim()))) setMemory('')
  }

  const submitChat = async (event: FormEvent) => {
    event.preventDefault()
    if (!wall || chat.trim() === '') return
    if (await run(() => wall.sendChat(chat.trim()))) setChat('')
  }

  const exportData = () => {
    const key = identity?.publicKey
    download({
      format: 'musee-2046-mes-donnees-v1',
      exportedAt: new Date().toISOString(),
      planetName,
      identity: identity ? { algorithm: identity.algorithm, publicKey: identity.publicKey, ephemeral: identity.ephemeral === true } : null,
      room: view
        ? {
            roomId: view.roomId,
            memories: view.memories
              .filter((entry) => entry.authorKey === key)
              .map(({ id, text, createdAt, lastTouched }) => ({ id, text, createdAt, lastTouched })),
            chat: view.chat.filter((entry) => entry.authorKey === key).map(({ id, text, createdAt }) => ({ id, text, createdAt })),
          }
        : null,
      planetDecision: loadPlanetDecision(),
      lastPlanetReviewId: loadLastPlanetReviewId(),
      note: 'La clé privée ne quitte jamais ce navigateur : elle n’est pas exportée.',
    })
  }

  const connection = view?.connection

  return (
    <section className="flex h-full flex-col gap-6 p-6">
      <h2 className="headline text-5xl">Le mur des visiteurs</h2>

      <div className="flex flex-col gap-3 border border-night-3 bg-night p-4">
        <p className="micro">Votre planète</p>
        <p className="flex items-center gap-3">
          <span aria-hidden="true" className="size-4 rounded-full" style={{ background: color, boxShadow: `0 0 12px ${color}` }} />
          <span className="font-future text-2xl tracking-wide">{planetName}</span>
        </p>
        <p className="text-sm text-bone-dim">
          {supported
            ? `Présence pair-à-pair : ${p2pState === 'idle' ? 'en attente' : p2pState} · ${visitors.length} ${visitors.length > 1 ? 'planètes' : 'planète'} en orbite`
            : 'Ce navigateur ne peut pas rejoindre le pair-à-pair (contexte sécurisé, IndexedDB, WebRTC et WebCrypto requis). Le musée reste utilisable.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              openPlanetDetective()
              onClose()
            }}
          >
            Ouvrir le contrôle planètes (Data Detective)
          </button>
          <button type="button" className="btn" onClick={exportData}>
            Exporter mes données locales (JSON)
          </button>
        </div>
      </div>

      {supported && (
        <>
          <div className="flex flex-col gap-2">
            <label htmlFor={ids.room} className="micro text-bone">
              Salle du mur
            </label>
            <select
              id={ids.room}
              value={roomId}
              onChange={(event) => changeRoom(event.target.value)}
              className="border border-night-3 bg-night px-3 py-2 text-bone"
            >
              {WALL_ROOMS.map((room) => (
                <option key={room.id} value={room.id}>
                  {room.label}
                </option>
              ))}
            </select>
            <ul aria-label="État du mur" className="flex flex-col gap-1 text-xs text-bone-dim">
              <li>{connection ? CONNECTION_LABELS[connection.state] : 'Ouverture du mur…'}</li>
              {connection && connection.peerIds.length > 0 && (
                <li>
                  {connection.peerIds.length} {connection.peerIds.length > 1 ? 'pairs' : 'pair'} dans cette salle
                </li>
              )}
              {connection && <li>{PERSISTENCE_LABELS[connection.persistence]}</li>}
              {identity?.ephemeral && <li>Identité temporaire : vos signatures changeront au prochain chargement.</li>}
              {view && view.rejectedRecords > 0 && <li>{view.rejectedRecords} fiche(s) rejetée(s) : signature ou format invalide.</li>}
              {connection?.error && <li className="text-amber">{connection.error}</li>}
            </ul>
          </div>

          {openError && (
            <p role="alert" className="text-sm text-amber">
              {openError}
            </p>
          )}
          {actionError && (
            <p role="alert" className="text-sm text-amber">
              {actionError}
            </p>
          )}

          <section aria-label="Souvenirs" className="flex flex-col gap-3">
            <h3 className="micro text-bone">Souvenirs signés</h3>
            <form onSubmit={(event) => void submitMemory(event)} className="flex flex-col gap-2">
              <label htmlFor={ids.memory} className="sr-only">
                Votre souvenir
              </label>
              <textarea
                id={ids.memory}
                value={memory}
                maxLength={LIMITS.textChars}
                rows={2}
                onChange={(event) => setMemory(event.target.value)}
                placeholder="Un souvenir de votre visite…"
                className="w-full border border-night-3 bg-night px-3 py-2 text-sm text-bone"
              />
              <button type="submit" className="btn self-start" disabled={!wall || memory.trim() === ''}>
                Laisser un souvenir
              </button>
            </form>
            {view && view.memories.length === 0 && <p className="text-sm text-bone-dim">Aucun souvenir dans cette salle.</p>}
            <ul className="flex flex-col gap-2">
              {view?.memories.map((entry) => (
                <li
                  key={entry.id}
                  className="border border-night-3 bg-night p-3 text-sm"
                  style={{ opacity: entry.faded ? 0.45 : 0.55 + 0.45 * entry.freshness }}
                >
                  <p className="break-words">{entry.text}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-bone-dim">
                    <span>Signé {entry.authorKey === identity?.publicKey ? '(vous)' : shortKey(entry.authorKey)}</span>
                    <span>· {when.format(new Date(entry.createdAt))}</span>
                    {entry.faded && (
                      <button type="button" className="btn px-2 py-0.5" disabled={!wall} onClick={() => wall && void run(() => wall.restoreMemory(entry.id))}>
                        Raviver
                      </button>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          </section>

          <section aria-label="Discussion" className="flex flex-col gap-3">
            <h3 className="micro text-bone">Discussion en direct</h3>
            <ol className="flex max-h-64 flex-col gap-1 overflow-y-auto text-sm">
              {view?.chat.slice(-CHAT_SHOWN).map((entry) => (
                <li key={entry.id} className="break-words">
                  <span className="text-xs text-bone-dim">
                    {entry.authorKey === identity?.publicKey ? 'Vous' : shortKey(entry.authorKey)} :
                  </span>{' '}
                  {entry.text}
                </li>
              ))}
            </ol>
            <form onSubmit={(event) => void submitChat(event)} className="flex gap-2">
              <label htmlFor={ids.chat} className="sr-only">
                Message
              </label>
              <input
                id={ids.chat}
                value={chat}
                maxLength={LIMITS.textChars}
                onChange={(event) => setChat(event.target.value)}
                placeholder="Écrire aux visiteurs présents…"
                className="min-w-0 flex-1 border border-night-3 bg-night px-3 py-2 text-sm text-bone"
              />
              <button type="submit" className="btn" disabled={!wall || chat.trim() === ''}>
                Envoyer
              </button>
            </form>
          </section>
        </>
      )}

      <details className="text-sm text-bone-dim">
        <summary className="micro cursor-pointer text-bone">Limites honnêtes du pair-à-pair</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
          <li>Les messages ne circulent qu’entre visiteurs connectés en même temps ; aucun serveur ne les garde.</li>
          <li>Les relais Nostr servent seulement à se découvrir : ils voient l’adresse réseau, pas le contenu du mur.</li>
          <li>Chaque fiche est signée par la clé de ce navigateur : on sait qu’elle n’a pas été modifiée, pas qui vous êtes.</li>
          <li>Effacer les données du site supprime votre clé et votre copie locale ; les autres visiteurs gardent la leur.</li>
          <li>Les souvenirs s’estompent avec le temps ; « Raviver » les remet en avant.</li>
          <li>Le compteur de planètes compte des onglets : une personne peut ouvrir plusieurs onglets, d’où le contrôle Data Detective.</li>
        </ul>
      </details>

      <button type="button" onClick={onClose} className="btn mt-auto self-start">
        Fermer
      </button>
    </section>
  )
}
