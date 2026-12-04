import type { DefiId } from '../defis/registry'
import { ROOM_IDS } from '../shared/types'
import type { RoomId } from '../shared/types'

export type Vec3 = [number, number, number]

export type HallDefiId = Exclude<DefiId, 'musee'>

export type HallTarget =
  | { kind: 'defi'; id: HallDefiId }
  | { kind: 'wing'; room: RoomId }
  | { kind: 'highlight'; room: RoomId; exhibitId: string }

export interface HallWing {
  room: RoomId
  title: string
}

export function targetKey(t: HallTarget): string {
  return t.kind === 'defi' ? `defi:${t.id}` : `${t.kind}:${t.room}`
}

export const HALL_CENTRE: Vec3 = [0, 0, -3]

const WING_RADIUS = 7.5
/** Each highlight stands beside its wing's piece, to the visitor's right, so it never hides the piece. */
const PEDESTAL_RADIUS = 5.5
const PEDESTAL_SIDE = 12
const DEFI_RADIUS = 7.2
const WING_SPREAD = 70

/** A floor point `radius` from the hall centre, `deg` degrees right of straight back (-z). */
function onRing(radius: number, deg: number): Vec3 {
  const a = (deg * Math.PI) / 180
  return [HALL_CENTRE[0] + radius * Math.sin(a), 0, HALL_CENTRE[2] - radius * Math.cos(a)]
}

const wingAngle = (i: number) => -WING_SPREAD + (2 * WING_SPREAD * i) / (ROOM_IDS.length - 1)

const byRoom = (radius: number, turn = 0) =>
  Object.fromEntries(ROOM_IDS.map((room, i) => [room, onRing(radius, wingAngle(i) + turn)])) as Record<RoomId, Vec3>

export const WING_POSITIONS = byRoom(WING_RADIUS)
export const PEDESTAL_POSITIONS = byRoom(PEDESTAL_RADIUS, PEDESTAL_SIDE)

/** Midway between neighbouring arches. */
const between = (i: number) => (wingAngle(i) + wingAngle(i + 1)) / 2

export const DEFI_POSITIONS: Record<HallDefiId, Vec3> = {
  guard: HALL_CENTRE,
  docagent: onRing(DEFI_RADIUS, between(0)),
  visitors: onRing(DEFI_RADIUS, between(1)),
  halloffame: onRing(DEFI_RADIUS, between(2)),
  terminal: onRing(DEFI_RADIUS, between(3)),
}

export const HALL_DEFI_IDS = Object.keys(DEFI_POSITIONS) as HallDefiId[]

export function positionOf(t: HallTarget): Vec3 {
  if (t.kind === 'defi') return DEFI_POSITIONS[t.id]
  return t.kind === 'wing' ? WING_POSITIONS[t.room] : PEDESTAL_POSITIONS[t.room]
}

/** One target per wing, per highlight pedestal and per défi; highlights carry no exhibit. */
export const ALL_TARGETS: HallTarget[] = [
  ...ROOM_IDS.map((room): HallTarget => ({ kind: 'wing', room })),
  ...ROOM_IDS.map((room): HallTarget => ({ kind: 'highlight', room, exhibitId: '' })),
  ...HALL_DEFI_IDS.map((id): HallTarget => ({ kind: 'defi', id })),
]
