import type { SolarVisitorPlanet } from '../../shared/solarPresence'

export const SOLAR_SUN = [-12, 22.5, -65] as const
export const SOLAR_VIEW_POSE = {
  position: [-6, 26, -15] as [number, number, number],
  target: [-12, 21.8, -65] as [number, number, number],
}
export const VISITOR_ORBITS = [9, 13.5, 18.2, 23.2, 28.5, 34, 40, 46, 52, 58] as const
export const LEAVE_MS = 450

export interface OrbitSlotEntry {
  readonly visitor: SolarVisitorPlanet
  readonly slot: number
  readonly leaving: boolean
  readonly leavingAt?: number
}

export interface PlanetBadgeDescriptor {
  readonly tag: string | null
  readonly name: string
  readonly accent: string
  readonly prominent: boolean
}

/** Orbital radius for a slot index, extending outward cleanly beyond the base ring list. */
export function visitorOrbit(slot: number): number {
  return VISITOR_ORBITS[slot % VISITOR_ORBITS.length]! + Math.floor(slot / VISITOR_ORBITS.length) * 5.0
}

/** Enforces a minimum visible sphere radius so smaller visitor worlds stay legible in the dome sky. */
export function planetVisualSize(rawSize: number): number {
  return Math.max(1.05, rawSize * 1.35)
}

/**
 * Deterministic starting angle around the sun (FNV-1a over sessionId).
 * Self planets start in the unobstructed lower-right/front panoramic bay beside the Sun.
 */
export function phaseOf(sessionId: string, self = false): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < sessionId.length; i++) {
    hash ^= sessionId.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  const unit = hash / 0x100000000
  return self ? 4.95 + unit * 0.9 : unit * Math.PI * 2
}

/**
 * Reconciles active visitor sessions with current 3D orbit slots so existing planets
 * keep their rings, departing planets fade out smoothly, and newcomers reuse freed slots.
 */
export function reconcileOrbitEntries(
  prev: readonly OrbitSlotEntry[],
  visitors: readonly SolarVisitorPlanet[],
  reduced: boolean,
  now = Date.now(),
): readonly OrbitSlotEntry[] {
  const byId = new Map(visitors.map((visitor) => [visitor.sessionId, visitor]))
  const kept: OrbitSlotEntry[] = []
  const usedSlots = new Set<number>()
  const seenIds = new Set<string>()

  for (const entry of prev) {
    const id = entry.visitor.sessionId
    seenIds.add(id)
    const active = byId.get(id)
    if (active) {
      kept.push({ visitor: active, slot: entry.slot, leaving: false })
      usedSlots.add(entry.slot)
    } else if (!reduced) {
      kept.push({
        visitor: entry.visitor,
        slot: entry.slot,
        leaving: true,
        leavingAt: entry.leaving ? entry.leavingAt : now,
      })
      usedSlots.add(entry.slot)
    }
  }

  for (const visitor of visitors) {
    if (seenIds.has(visitor.sessionId)) continue
    let slot = 0
    while (usedSlots.has(slot)) slot += 1
    usedSlots.add(slot)
    kept.push({ visitor, slot, leaving: false })
  }

  return kept
}

/** Drops leaving entries once their fade-out window has elapsed, preserving identity if unchanged. */
export function pruneLeftOrbitEntries(entries: readonly OrbitSlotEntry[], now = Date.now()): readonly OrbitSlotEntry[] {
  const expired = entries.some((entry) => entry.leaving && (entry.leavingAt ?? 0) + LEAVE_MS <= now)
  if (!expired) return entries
  return entries.filter((entry) => !(entry.leaving && (entry.leavingAt ?? 0) + LEAVE_MS <= now))
}

/** Visual badge style and label for a visitor's floating 3D marker. */
export function describePlanetBadge(
  visitor: Pick<SolarVisitorPlanet, 'planetName' | 'self' | 'duplicate' | 'resolved'>,
): PlanetBadgeDescriptor {
  if (visitor.duplicate && !visitor.resolved) {
    return {
      tag: visitor.self ? '★ VOUS · DOUBLON' : 'DOUBLON',
      name: visitor.planetName,
      accent: '#ffb347',
      prominent: visitor.self,
    }
  }
  if (visitor.self) {
    return {
      tag: '★ VOUS',
      name: visitor.planetName,
      accent: '#7cf7f0',
      prominent: true,
    }
  }
  if (visitor.duplicate && visitor.resolved) {
    return {
      tag: 'CORRIGÉ',
      name: visitor.planetName,
      accent: '#8a8f9c',
      prominent: false,
    }
  }
  return {
    tag: null,
    name: visitor.planetName,
    accent: '#5ee6e0',
    prominent: false,
  }
}
