import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { isP2PSupported } from '../p2p/support'
import { getMuseum, getState, postExhibit, postLight } from './api'
import { syncLivePlanetSessions } from './solarPresence'
import type { Exhibit, ExhibitDraft, Peer, Room, RoomId, Vote } from './types'

export type { Peer }

export interface MuseumContextValue {
  rooms: Room[]
  exhibits: Exhibit[]
  addExhibit: (draft: ExhibitDraft) => Promise<Exhibit>
  litRooms: RoomId[]
  lightRoom: (roomId: RoomId) => Promise<void>
  votes: Vote[]
  castVote: (exhibitId: string) => void
  peers: Peer[]
  seen: ReadonlySet<string>
  markSeen: (exhibitId: string) => void
}

const SEEN_KEY = 'musee2046.seen'

function readSeen(): Set<string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]')
    if (Array.isArray(parsed)) return new Set(parsed.filter((id): id is string => typeof id === 'string'))
  } catch {
    // corrupted storage: start fresh
  }
  return new Set()
}

const MuseumContext = createContext<MuseumContextValue | null>(null)

export function MuseumProvider({ children }: { children: ReactNode }) {
  const [rooms, setRooms] = useState<Room[]>([])
  const [fetched, setFetched] = useState<Exhibit[]>([])
  const [added, setAdded] = useState<Exhibit[]>([])
  const [litRooms, setLitRooms] = useState<RoomId[]>([])
  const [votes, setVotes] = useState<Vote[]>([])
  const [seen, setSeen] = useState<ReadonlySet<string>>(readSeen)
  const [peers, setPeers] = useState<Peer[]>([])

  useEffect(() => {
    let cancelled = false
    getMuseum()
      .then((museum) => {
        if (cancelled) return
        setRooms(museum.rooms)
        setFetched(museum.exhibits)
      })
      .catch(() => {})
    getState()
      .then((state) => {
        if (!cancelled) setLitRooms(state.litRooms)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  // Présence P2P du hall : chargée à la demande (trystero reste dans un chunk paresseux), jamais en test.
  useEffect(() => {
    if (import.meta.env.MODE === 'test' || !isP2PSupported()) return
    let cancelled = false
    let presence: { close(): Promise<void> } | undefined
    let unsubscribe: (() => void) | undefined
    void (async () => {
      try {
        const p2p = await import('../p2p')
        if (cancelled) return
        const planetName = p2p.resolveVisitorPlanetName(window.location.search)
        const identity = await p2p.loadOrCreateIdentity()
        if (cancelled) return
        const opened = await p2p.openPresence({ identity, planetName })
        presence = opened
        if (cancelled) {
          void opened.close().catch(() => {})
          return
        }
        const apply = (view: ReturnType<typeof opened.getView>) => {
          setPeers(
            view.sessions.map((s) => ({
              peerId: s.sessionId,
              self: s.self,
              joinedAt: s.joinedAt,
              participantHash: s.participantHash,
              planetName: s.planetName,
            })),
          )
          syncLivePlanetSessions(p2p.toPlanetSessions(view.sessions), view.state)
        }
        unsubscribe = opened.subscribe(apply)
        apply(opened.getView())
      } catch {
        // Présence indisponible : le musée reste utilisable sans pairs.
      }
    })()
    return () => {
      cancelled = true
      unsubscribe?.()
      void presence?.close().catch(() => {})
    }
  }, [])

  useEffect(() => {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen]))
  }, [seen])

  const exhibits = useMemo(() => {
    const ids = new Set(fetched.map((e) => e.id))
    return [...fetched, ...added.filter((e) => !ids.has(e.id))]
  }, [fetched, added])

  const addExhibit = useCallback(async (draft: ExhibitDraft) => {
    const created = await postExhibit(draft)
    setAdded((prev) => [...prev.filter((e) => e.id !== created.id), created])
    return created
  }, [])

  const lightRoom = useCallback(async (roomId: RoomId) => {
    const state = await postLight(roomId)
    setLitRooms(state.litRooms)
  }, [])

  const castVote = useCallback((exhibitId: string) => {
    setVotes((prev) => [...prev, { voteId: crypto.randomUUID(), exhibitId, peerId: 'local', at: Date.now() }])
  }, [])

  const markSeen = useCallback((exhibitId: string) => {
    setSeen((prev) => (prev.has(exhibitId) ? prev : new Set(prev).add(exhibitId)))
  }, [])

  const value = useMemo<MuseumContextValue>(
    () => ({ rooms, exhibits, addExhibit, litRooms, lightRoom, votes, castVote, peers, seen, markSeen }),
    [rooms, exhibits, addExhibit, litRooms, lightRoom, votes, castVote, peers, seen, markSeen],
  )

  return <MuseumContext.Provider value={value}>{children}</MuseumContext.Provider>
}

// oxlint-disable-next-line react/only-export-components -- TEAM.md §5 puts provider and hook in this one file
export function useMuseum(): MuseumContextValue {
  const value = useContext(MuseumContext)
  if (!value) throw new Error('useMuseum must be used inside <MuseumProvider>')
  return value
}
