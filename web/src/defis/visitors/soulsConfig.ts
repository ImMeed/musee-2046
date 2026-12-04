import type { PresenceSession, RoomConnectionState, PersistenceMode, SoulDecision, SoulRecord, WallView } from '../../p2p'
import type { Peer, Room, RoomId } from '../../shared/types'

/* -------------------------------- Config -------------------------------- */

/** Data Detective base URL, without trailing slash. Empty string when unset: nothing is sent. */
export function getDetectiveUrl(): string {
  return (import.meta.env.VITE_DETECTIVE_URL ?? '').trim().replace(/\/+$/, '')
}

/** First room of the visit order, or `sante` before the museum has loaded. */
export function defaultRoomId(rooms: readonly Room[]): RoomId {
  return [...rooms].sort((a, b) => a.order - b.order)[0]?.id ?? 'sante'
}

/* ------------------------------- P2P status ------------------------------ */

export type LinkStatus = 'unavailable' | 'connecting' | 'connected' | 'local' | 'offline'

export const LINK_LABEL: Record<LinkStatus, string> = {
  unavailable: 'P2P indisponible (HTTPS requis)',
  connecting: 'Connexion P2P…',
  connected: 'P2P actif (WebRTC)',
  local: 'Mode local (IndexedDB)',
  offline: 'Hors ligne (données locales)',
}

export const LINK_DOT: Record<LinkStatus, string> = {
  unavailable: 'bg-memory',
  connecting: 'bg-amber animate-pulse motion-reduce:animate-none',
  connected: 'bg-future',
  local: 'bg-bone-dim',
  offline: 'bg-memory',
}

export function linkStatus(supported: boolean, online: boolean, state: RoomConnectionState | null): LinkStatus {
  if (!supported) return 'unavailable'
  if (!online || state === 'offline' || state === 'closed') return 'offline'
  if (state === 'connected') return 'connected'
  if (state === 'no-peers') return 'local'
  return 'connecting'
}

export function storageLabel(persistence: PersistenceMode | null): string {
  if (persistence === 'indexeddb') return 'IndexedDB local'
  if (persistence === 'pending') return 'Stockage…'
  return 'Mémoire'
}

/* ------------------------------- Sessions -------------------------------- */

/** Peers coming from presence carry the four session fields; the others are ignored. */
export function toSessions(peers: readonly Peer[]): PresenceSession[] {
  const sessions: PresenceSession[] = []
  for (const peer of peers) {
    if (typeof peer.participantHash !== 'string' || typeof peer.joinedAt !== 'number') continue
    sessions.push({ sessionId: peer.peerId, participantHash: peer.participantHash, joinedAt: peer.joinedAt, self: peer.self === true })
  }
  return sessions
}

export interface SoulRow {
  readonly recordId: string
  /** Pseudonym of the browser in this snapshot (`p1`, `p2`, ...). */
  readonly soul: string
  readonly joinedAt: number
  readonly self: boolean
  readonly replayed: boolean
}

/**
 * Sessions in snapshot order next to their record. Same order as `buildSoulSnapshot`
 * (arrival time, then session id), so row `i` describes record `i`.
 */
export function soulRows(sessions: readonly PresenceSession[], records: readonly SoulRecord[]): SoulRow[] {
  const ordered = [...sessions].sort(
    (a, b) => a.joinedAt - b.joinedAt || (a.sessionId < b.sessionId ? -1 : a.sessionId > b.sessionId ? 1 : 0),
  )
  return ordered.map((session, index) => ({
    recordId: records[index]?.recordId ?? '—',
    soul: records[index]?.participantHash ?? '—',
    joinedAt: session.joinedAt,
    self: session.self,
    replayed: session.sessionId.startsWith('rejeu-'),
  }))
}

/* ------------------------------- Formatting ------------------------------ */

const percentFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2, signDisplay: 'exceptZero' })

export const soulsLabel = (count: number) => `${count} ${Math.abs(count) > 1 ? 'âmes' : 'âme'}`
export const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '0')
export const percentLabel = (value: number | null) => (value === null ? '—' : `${percentFormat.format(value).replace(/^[-−]/, '−')} %`)
export const shortHash = (hash: string) => `${hash.slice(0, 12)}…`
/** `abcd·ef01·2345`: enough to recognise a key, too short to be one. */
export const fingerprint = (hash: string) => hash.slice(0, 12).match(/.{1,4}/g)?.join('·') ?? ''

/* -------------------------------- Export --------------------------------- */

export interface LocalExport {
  readonly format: 'musee-2046-visiteurs-v1'
  readonly exportedAt: string
  readonly identityFingerprint: string | null
  readonly roomId: string
  readonly memories: ReadonlyArray<{ id: string; text: string; createdAt: number; lastTouched: number; mine: boolean }>
  readonly chat: ReadonlyArray<{ id: string; text: string; createdAt: number; mine: boolean }>
  readonly soulDecision: SoulDecision | null
  readonly lastSoulReviewId: string | null
}

/** Everything this device holds for the visitors' wall, without keys or transport ids. */
export function buildLocalExport(input: {
  now: number
  roomId: string
  view: WallView | null
  publicKey: string | null
  identityFingerprint: string | null
  soulDecision: SoulDecision | null
  lastSoulReviewId: string | null
}): LocalExport {
  const mine = (authorKey: string) => input.publicKey !== null && authorKey === input.publicKey
  return {
    format: 'musee-2046-visiteurs-v1',
    exportedAt: new Date(input.now).toISOString(),
    identityFingerprint: input.identityFingerprint,
    roomId: input.roomId,
    memories: (input.view?.memories ?? []).map((m) => ({
      id: m.id,
      text: m.text,
      createdAt: m.createdAt,
      lastTouched: m.lastTouched,
      mine: mine(m.authorKey),
    })),
    chat: (input.view?.chat ?? []).map((c) => ({ id: c.id, text: c.text, createdAt: c.createdAt, mine: mine(c.authorKey) })),
    soulDecision: input.soulDecision,
    lastSoulReviewId: input.lastSoulReviewId,
  }
}
