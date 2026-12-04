import type { PanelLayout } from '../tour/inspect'
import type { Pose, ScrollPath } from '../motion/path'
import { ROOM_IDS } from '../shared/types'
import type { RoomId } from '../shared/types'
import { fovFor, wideFor } from './camera'
import { HALL_CENTRE, WING_POSITIONS, positionOf } from './targets'
import type { HallTarget, Vec3 } from './targets'

export type HallStop = 'entrance' | RoomId
/** The tour of the hall: the doorway view, then each wing's piece from left to right. */
export const HALL_STOPS: HallStop[] = ['entrance', ...ROOM_IDS]

/** The camera walks a circle this far from the centre, clear of the sentinel and the pedestals. */
export const WALK_RADIUS = 3.2
const EYE = 1.85
const LOOK_Y = 1.9

const [CX, , CZ] = HALL_CENTRE

function towards(at: Vec3, radius: number, y: number): Vec3 {
  const dx = at[0] - CX
  const dz = at[2] - CZ
  const len = Math.hypot(dx, dz)
  return [CX + (dx / len) * radius, y, CZ + (dz / len) * radius]
}

/** Standing on the walk, facing a wing's piece with its pedestal in the foreground. */
export function wingStop(room: RoomId): Pose {
  const wing = WING_POSITIONS[room]
  return { position: towards(wing, WALK_RADIUS, EYE), target: [wing[0], LOOK_Y, wing[2]] }
}

export function hallPath(aspect: number): ScrollPath {
  const a = aspect > 0 ? aspect : 16 / 9
  const wide = wideFor(a)
  const first = WING_POSITIONS[ROOM_IDS[0]]
  // From the doorway the camera steps in front of the sentinel, already turning towards the first wing.
  const approach: Pose = {
    position: [CX + 0.6, 2.0, CZ + WALK_RADIUS + 1.2],
    target: [(first[0] + CX) / 2, LOOK_Y, (first[2] + CZ) / 2 - 1],
  }
  return { fov: fovFor(a), keys: [wide, approach, ...ROOM_IDS.map(wingStop)], stops: [0, ...ROOM_IDS.map((_, i) => i + 2)] }
}

/** The stop a target is seen from, or null for the défis between wings. */
export function stopOf(t: HallTarget): number | null {
  if (t.kind === 'defi') return null
  return HALL_STOPS.indexOf(t.room)
}

interface Framing {
  /** Height of the look point above the target's floor position. */
  height: number
  eye: number
  /** Horizontal distance from the target towards the hall centre. */
  distance: number
}

function framingOf(t: HallTarget): Framing {
  if (t.kind === 'wing') return { height: 1.6, eye: 1.75, distance: 4.9 }
  if (t.kind === 'highlight') return { height: 1.15, eye: 1.75, distance: 2.4 }
  if (t.id === 'guard') return { height: 2.2, eye: 2.3, distance: 4.6 }
  if (t.id === 'terminal') return { height: 0.55, eye: 1.4, distance: 3.2 }
  return { height: 1.3, eye: 1.7, distance: 4.2 }
}

/**
 * Each défi stands between two wings, just past the previous wing's highlight showcase. Seen straight from the
 * centre, that showcase and the wing wall sit in the line of sight, so the camera comes in from the other side.
 */
export const DEFI_APPROACH = (40 * Math.PI) / 180

/** Unit floor vector from a target towards where the camera stands. */
function approachOf(t: HallTarget, at: Vec3): [number, number] {
  let [qx, qz] = [CX, CZ]
  if (t.kind === 'defi' && t.id !== 'guard') {
    const angle = Math.atan2(at[0] - CX, CZ - at[2]) + DEFI_APPROACH
    qx = CX + WALK_RADIUS * Math.sin(angle)
    qz = CZ - WALK_RADIUS * Math.cos(angle)
  }
  const dx = qx - at[0]
  const dz = qz - at[2]
  const len = Math.hypot(dx, dz)
  return len > 1e-6 ? [dx / len, dz / len] : [0, 1]
}

/** Where the inspected object should sit, in NDC x, so a right-hand side panel leaves it in view. */
const SIDE_NDC = -0.27
/** Lowers the look target so an object sits in the upper part of the screen, above a bottom panel. */
const BOTTOM_DROP = 0.32

/** Close framing for an inspected target, kept clear of the side or bottom panel. */
export function focusPose(t: HallTarget, layout: PanelLayout, aspect: number): Pose {
  const { height, eye, distance: d } = framingOf(t)
  const at = positionOf(t)
  const [bx, bz] = approachOf(t, at)
  const position: Vec3 = [at[0] + bx * d, eye, at[2] + bz * d]
  const point: Vec3 = [at[0], at[1] + height, at[2]]
  if (layout === 'bottom') return { position, target: [point[0], point[1] - d * BOTTOM_DROP, point[2]] }
  const a = aspect > 0 ? aspect : 16 / 9
  // Turning right by this much puts the object at SIDE_NDC; right of the view is (bz, -bx).
  const shift = -SIDE_NDC * Math.tan((fovFor(a) * Math.PI) / 360) * a * d
  return { position, target: [point[0] + bz * shift, point[1], point[2] - bx * shift] }
}
