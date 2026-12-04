export const ROOM_IDS = ['sante', 'espace', 'numerique', 'climat', 'societe'] as const
export type RoomId = (typeof ROOM_IDS)[number]

export interface Room {
  id: RoomId
  title: string
  theme: string
  order: number
}

export interface ExhibitDraft {
  title: string
  year: number
  room: RoomId
  kind: 'real' | 'imagined'
  summary: string
  body: string
  sources: string[]
  image?: string
  model?: string
}

export interface Exhibit extends ExhibitDraft {
  id: string
  addedBy: 'team' | 'docagent'
}

export interface Museum {
  rooms: Room[]
  exhibits: Exhibit[]
}

export interface MuseumState {
  litRooms: RoomId[]
}

export interface Vote {
  voteId: string
  exhibitId: string
  peerId: string
  at: number
}

/** A browser present in the hall. Without P2P the list stays empty. */
export interface Peer {
  peerId: string
  /** This browser's own session. */
  readonly self?: boolean
  readonly joinedAt?: number
  /** SHA-256 of the session's public key: one value per browser profile ("une âme"). */
  readonly participantHash?: string
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}
