import { useSyncExternalStore } from 'react'
import {
  buildPlanetSnapshot,
  getPlanetAppearance,
  withReplayedPlanetDuplicate,
  type PlanetAppearance,
  type PlanetSession,
} from '../p2p/planets'
import type { PresenceState } from '../p2p/presence'

/**
 * Planètes des visiteurs du système solaire : sessions P2P vivantes, copies de
 * démonstration locales, doublons corrigés et notifications d'arrivée/départ.
 * Store externe (useSyncExternalStore), comme guardMood. Rien n'est envoyé.
 */

export interface SolarNotification {
  readonly id: string
  readonly kind: 'join' | 'leave'
  readonly planetName: string
  readonly color: string
  readonly self: boolean
  readonly duplicate: boolean
  readonly simulated: boolean
  readonly at: number
}

export interface SolarState {
  readonly liveSessions: readonly PlanetSession[]
  readonly simulatedSessions: readonly PlanetSession[]
  readonly resolvedDuplicateIds: ReadonlySet<string>
  readonly notifications: readonly SolarNotification[]
  readonly detectiveOpen: boolean
  readonly p2pState: PresenceState | 'idle'
}

export interface SolarVisitorPlanet extends PlanetSession {
  /** Étiquette de l'instantané (`planete-a`, ...), dans l'ordre de buildPlanetSnapshot. */
  readonly recordId: string
  readonly appearance: PlanetAppearance
  /** Une session plus ancienne porte déjà exactement ce nom. */
  readonly duplicate: boolean
  /** Doublon dont la correction a été acceptée. */
  readonly resolved: boolean
}

export const MAX_SOLAR_NOTIFICATIONS = 4
export const SOLAR_NOTIFICATION_MS = 3000

const INITIAL: SolarState = {
  liveSessions: [],
  simulatedSessions: [],
  resolvedDuplicateIds: new Set(),
  notifications: [],
  detectiveOpen: false,
  p2pState: 'idle',
}

let state: SolarState = INITIAL
let visitors: readonly SolarVisitorPlanet[] = []
let notificationSeq = 0
const timers = new Map<string, ReturnType<typeof setTimeout>>()
const listeners = new Set<() => void>()

const bySessionOrder = (first: PlanetSession, second: PlanetSession): number =>
  first.joinedAt - second.joinedAt ||
  (first.sessionId < second.sessionId ? -1 : first.sessionId > second.sessionId ? 1 : 0)

function computeVisitors(next: SolarState): readonly SolarVisitorPlanet[] {
  const sessions = [...next.liveSessions, ...next.simulatedSessions].sort(bySessionOrder)
  const records = buildPlanetSnapshot(sessions)
  const seen = new Set<string>()
  return sessions.map((session, index) => {
    const duplicate = seen.has(session.planetName)
    seen.add(session.planetName)
    return {
      ...session,
      recordId: records[index]!.recordId,
      appearance: getPlanetAppearance(session.planetName),
      duplicate,
      resolved: next.resolvedDuplicateIds.has(session.sessionId),
    }
  })
}

function setState(patch: Partial<SolarState>): void {
  const next = { ...state, ...patch }
  if (
    next.liveSessions !== state.liveSessions ||
    next.simulatedSessions !== state.simulatedSessions ||
    next.resolvedDuplicateIds !== state.resolvedDuplicateIds
  ) {
    visitors = computeVisitors(next)
  }
  state = next
  for (const listener of [...listeners]) listener()
}

function clearTimer(id: string): void {
  const timer = timers.get(id)
  if (timer !== undefined) clearTimeout(timer)
  timers.delete(id)
}

function buildNotification(
  kind: SolarNotification['kind'],
  session: PlanetSession,
  duplicate: boolean,
): SolarNotification {
  notificationSeq += 1
  return {
    id: `solaire-${notificationSeq}`,
    kind,
    planetName: session.planetName,
    color: getPlanetAppearance(session.planetName).color,
    self: session.self,
    duplicate,
    simulated: session.simulated === true,
    at: Date.now(),
  }
}

/** Ajoute des notifications, garde les plus récentes et programme leur disparition. */
function pushNotifications(
  current: readonly SolarNotification[],
  added: readonly SolarNotification[],
): readonly SolarNotification[] {
  if (added.length === 0) return current
  const all = [...current, ...added]
  const kept = all.slice(-MAX_SOLAR_NOTIFICATIONS)
  for (const dropped of all.slice(0, all.length - kept.length)) clearTimer(dropped.id)
  for (const notification of added) {
    if (!kept.includes(notification)) continue
    timers.set(
      notification.id,
      setTimeout(() => dismissSolarNotification(notification.id), SOLAR_NOTIFICATION_MS),
    )
  }
  return kept
}

function duplicateIds(list: readonly SolarVisitorPlanet[]): Set<string> {
  return new Set(list.filter((visitor) => visitor.duplicate).map((visitor) => visitor.sessionId))
}

/** Les ids corrigés qui désignent encore une planète présente. */
function keepPresent(ids: ReadonlySet<string>, sessions: readonly PlanetSession[]): ReadonlySet<string> {
  const present = new Set(sessions.map((session) => session.sessionId))
  const kept = [...ids].filter((id) => present.has(id))
  return kept.length === ids.size ? ids : new Set(kept)
}

/** Met à jour les sessions P2P vivantes et annonce chaque arrivée (soi compris) et chaque départ. */
export function syncLivePlanetSessions(
  sessions: readonly PlanetSession[],
  presenceState: PresenceState,
): void {
  const before = visitors
  const previous = new Map(state.liveSessions.map((session) => [session.sessionId, session]))
  const current = new Map(sessions.map((session) => [session.sessionId, session]))
  const joined = sessions.filter((session) => !previous.has(session.sessionId))
  const left = state.liveSessions.filter((session) => !current.has(session.sessionId))
  const changed =
    joined.length > 0 ||
    left.length > 0 ||
    sessions.some((session) => previous.get(session.sessionId)?.planetName !== session.planetName)

  if (!changed) {
    if (presenceState !== state.p2pState) setState({ p2pState: presenceState })
    return
  }

  const liveSessions = [...sessions]
  const after = computeVisitors({ ...state, liveSessions })
  const duplicatesAfter = duplicateIds(after)
  const duplicatesBefore = duplicateIds(before)
  const added = [
    ...joined.map((session) => buildNotification('join', session, duplicatesAfter.has(session.sessionId))),
    ...left.map((session) => buildNotification('leave', session, duplicatesBefore.has(session.sessionId))),
  ]
  setState({
    liveSessions,
    p2pState: presenceState,
    resolvedDuplicateIds: keepPresent(state.resolvedDuplicateIds, [...liveSessions, ...state.simulatedSessions]),
    notifications: pushNotifications(state.notifications, added),
  })
}

/**
 * Démo : ajoute localement une copie de la planète de cet onglet (jamais
 * diffusée). Retourne la planète ajoutée, ou null s'il n'y a rien à copier.
 */
export function replayDuplicatePlanet(): PlanetSession | null {
  const all = [...state.liveSessions, ...state.simulatedSessions]
  const replayed = withReplayedPlanetDuplicate(all)
  const copy = replayed.length > all.length ? replayed[replayed.length - 1] : undefined
  if (!copy) return null
  const taken = new Set(all.map((session) => session.sessionId))
  let sessionId = copy.sessionId
  for (let n = 2; taken.has(sessionId); n += 1) sessionId = `${copy.sessionId}-${n}`
  const added: PlanetSession = { ...copy, sessionId, simulated: true }
  const simulatedSessions = [...state.simulatedSessions, added]
  const duplicate = duplicateIds(computeVisitors({ ...state, simulatedSessions })).has(sessionId)
  setState({
    simulatedSessions,
    notifications: pushNotifications(state.notifications, [buildNotification('join', added, duplicate)]),
  })
  return added
}

/** Retire la dernière planète simulée. Retourne la planète retirée, ou null. */
export function removeLastSimulatedPlanet(): PlanetSession | null {
  const removed = state.simulatedSessions[state.simulatedSessions.length - 1]
  if (!removed) return null
  const duplicate = visitors.find((visitor) => visitor.sessionId === removed.sessionId)?.duplicate ?? false
  const simulatedSessions = state.simulatedSessions.slice(0, -1)
  setState({
    simulatedSessions,
    resolvedDuplicateIds: keepPresent(state.resolvedDuplicateIds, [...state.liveSessions, ...simulatedSessions]),
    notifications: pushNotifications(state.notifications, [buildNotification('leave', removed, duplicate)]),
  })
  return removed
}

export function dismissSolarNotification(id: string): void {
  clearTimer(id)
  if (!state.notifications.some((notification) => notification.id === id)) return
  setState({ notifications: state.notifications.filter((notification) => notification.id !== id) })
}

/** Marque ces sessions comme doublons corrigés (correction acceptée). */
export function setResolvedDuplicateIds(ids: Iterable<string>): void {
  setState({ resolvedDuplicateIds: new Set(ids) })
}

export function clearResolvedDuplicates(): void {
  if (state.resolvedDuplicateIds.size === 0) return
  setState({ resolvedDuplicateIds: new Set() })
}

export function openPlanetDetective(): void {
  if (!state.detectiveOpen) setState({ detectiveOpen: true })
}

export function closePlanetDetective(): void {
  if (state.detectiveOpen) setState({ detectiveOpen: false })
}

export function getSolarState(): SolarState {
  return state
}

/** Planètes en orbite, sessions vivantes et simulées, dans l'ordre de l'instantané. */
export function getSolarVisitors(): readonly SolarVisitorPlanet[] {
  return visitors
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useSolarState(): SolarState {
  return useSyncExternalStore(subscribe, getSolarState, getSolarState)
}

export function useSolarVisitors(): readonly SolarVisitorPlanet[] {
  return useSyncExternalStore(subscribe, getSolarVisitors, getSolarVisitors)
}

/** Retour à l'état initial (tests, démontage). */
export function resetSolarPresence(): void {
  for (const id of [...timers.keys()]) clearTimer(id)
  notificationSeq = 0
  visitors = []
  state = INITIAL
  for (const listener of [...listeners]) listener()
}
