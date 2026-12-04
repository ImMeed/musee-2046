import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { isP2PSupported } from '../p2p/support'
import type { PresenceView, Votes, VotesView } from '../p2p'
import { getMuseum, getState, postExhibit, postLight } from './api'
import type { Exhibit, ExhibitDraft, Peer, Room, RoomId, Vote } from './types'

export type { Peer } from './types'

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

/** P2P never runs in unit tests (no relays from jsdom), nor outside a secure, capable browser. */
function p2pEnabled(): boolean {
  return import.meta.env.MODE !== 'test' && isP2PSupported()
}

const toPeers = (view: PresenceView): Peer[] =>
  view.sessions.map((s) => ({ peerId: s.sessionId, self: s.self, joinedAt: s.joinedAt, participantHash: s.participantHash }))

/** Silences the rejection of a background close: the handle is gone either way. */
const quietly = (promise: Promise<unknown> | undefined) => void promise?.catch(() => {})

export function MuseumProvider({ children }: { children: ReactNode }) {
  const [rooms, setRooms] = useState<Room[]>([])
  const [fetched, setFetched] = useState<Exhibit[]>([])
  const [added, setAdded] = useState<Exhibit[]>([])
  const [litRooms, setLitRooms] = useState<RoomId[]>([])
  const [localVotes, setLocalVotes] = useState<Vote[]>([])
  const [p2pVotes, setP2pVotes] = useState<Vote[]>([])
  const [peers, setPeers] = useState<Peer[]>([])
  const [seen, setSeen] = useState<ReadonlySet<string>>(readSeen)
  const votesHandle = useRef<Votes | null>(null)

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

  // Live presence and signed votes. The P2P code (yjs, trystero) is loaded on demand,
  // so it stays out of the hall's first bundle. Without it, everything stays local.
  useEffect(() => {
    if (!p2pEnabled()) return
    let cancelled = false
    let votes: Votes | null = null
    let presence: { close(): Promise<void> } | null = null
    const unsubscribe: Array<() => void> = []

    void (async () => {
      const p2p = await import('../p2p')
      const identity = await p2p.loadOrCreateIdentity()
      if (cancelled) return

      // A voter's public key is replaced by its SHA-256, the same value presence uses.
      const hashes = new Map<string, Promise<string>>()
      const hashOf = (key: string) => {
        let hash = hashes.get(key)
        if (!hash) {
          hash = p2p.hashParticipant(key)
          hashes.set(key, hash)
        }
        return hash
      }
      let latest = 0
      const syncVotes = (view: VotesView) => {
        const token = ++latest
        void Promise.all(
          view.votes.map(async (v) => ({ voteId: v.voteId, exhibitId: v.exhibitId, peerId: await hashOf(v.authorKey), at: v.at })),
        ).then((list) => {
          if (!cancelled && token === latest) setP2pVotes(list)
        })
      }
      votes = p2p.openVotes({ identity })
      votesHandle.current = votes
      unsubscribe.push(votes.subscribe(syncVotes))

      const opened = await p2p.openPresence({ identity })
      if (cancelled) {
        quietly(opened.close())
        return
      }
      presence = opened
      unsubscribe.push(opened.subscribe((view) => setPeers(toPeers(view))))
    })().catch(() => {
      // Storage blocked, relays unreachable…: the museum keeps working locally.
    })

    return () => {
      cancelled = true
      unsubscribe.forEach((stop) => stop())
      votesHandle.current = null
      quietly(votes?.close())
      quietly(presence?.close())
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
    const keepLocal = () =>
      setLocalVotes((prev) => [...prev, { voteId: crypto.randomUUID(), exhibitId, peerId: 'local', at: Date.now() }])
    const handle = votesHandle.current
    if (!handle) return keepLocal()
    // Closed handle or rate limit: the vote still counts on this device.
    handle.castVote(exhibitId).catch(keepLocal)
  }, [])

  const votes = useMemo(() => (p2pVotes.length === 0 ? localVotes : [...p2pVotes, ...localVotes]), [p2pVotes, localVotes])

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
