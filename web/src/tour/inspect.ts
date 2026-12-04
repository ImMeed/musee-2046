import type { TourExhibit } from './exhibits'
import { FRAME, HALF_W, HALL, OBJECT_CENTRE, OBJECT_SIZE, PICTURE_H, pictureFrame } from './layout'
import type { Vec3 } from './layout'
import { STOP_IDS, samplePose } from './path'
import type { Pose, TourPath } from './path'

export type PanelLayout = 'side' | 'bottom'

/** The part of the screen (NDC centre and half-size) left free by the information panel. */
export const FREE_SCREEN: Record<PanelLayout, { centre: [number, number]; half: [number, number] }> = {
  side: { centre: [-0.34, 0.04], half: [0.56, 0.8] },
  bottom: { centre: [0, 0.47], half: [0.86, 0.4] },
}
/** Lowest the camera drops to lift an exhibit above a bottom panel; the rest is a tilt. */
const MIN_EYE = 1.1
/** Share of the free area the exhibit fills: leaves a margin and room for the tilt's perspective. */
const FILL = 0.86
/** Distance kept between the camera and the walls. */
const WALL_GAP = 0.8

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a: Vec3, b: Vec3, s = 1): Vec3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/** Centre, half-size (width, height) and viewing direction of an exhibit. */
export function subject(path: TourPath, e: TourExhibit): { at: Vec3; half: [number, number]; forward: Vec3 } {
  if (e.kind === 'picture') {
    const { centre, normal } = pictureFrame(e.placement)
    return { at: centre, half: [(PICTURE_H * e.aspect) / 2 + FRAME, PICTURE_H / 2 + FRAME], forward: [-normal[0], 0, -normal[2]] }
  }
  const stop = samplePose(path, path.stops[STOP_IDS.indexOf(e.stop)])
  const towards = sub(OBJECT_CENTRE, stop.position)
  // Round the half-size up: a model's corners come nearer the camera than its centre.
  return { at: OBJECT_CENTRE, half: [OBJECT_SIZE * 0.6, OBJECT_SIZE * 0.6], forward: norm([towards[0], 0, towards[2]]) }
}

/** How far the camera can back away from `at` along -forward before it nears a wall. */
function room(at: Vec3, forward: Vec3): number {
  const limits = [
    forward[0] < 0 ? (HALF_W - WALL_GAP - at[0]) / -forward[0] : Infinity,
    forward[0] > 0 ? (at[0] + HALF_W - WALL_GAP) / forward[0] : Infinity,
    forward[2] < 0 ? (HALL.front - WALL_GAP - at[2]) / -forward[2] : Infinity,
    forward[2] > 0 ? (at[2] - HALL.back - WALL_GAP) / forward[2] : Infinity,
  ]
  return Math.min(...limits)
}

/**
 * The exhibit seen square on, far enough back to fit in the free part of the screen and
 * shifted sideways (a pan, so pictures never skew) to sit there, clear of the panel.
 */
export function inspectPose(path: TourPath, e: TourExhibit, layout: PanelLayout, aspect: number): Pose {
  const { at, half, forward } = subject(path, e)
  const free = FREE_SCREEN[layout]
  const tanV = Math.tan((path.fov * Math.PI) / 360)
  const fit = Math.max(half[0] / (free.half[0] * tanV * aspect), half[1] / (free.half[1] * tanV)) / FILL
  const right = norm(cross(forward, [0, 1, 0]))
  const across = free.centre[0] * tanV * aspect
  // Panning sideways moves the camera off the exhibit's axis, so keep that path clear of the walls too.
  const d = Math.min(fit, room(at, forward), room(add(at, right, -across * fit), forward))
  const pan = -free.centre[0] * tanV * aspect * d
  const lift = free.centre[1] * tanV * d
  const drop = Math.min(lift, Math.max(0, at[1] - MIN_EYE))
  const position = add(add(add(at, forward, -d), right, pan), [0, 1, 0], -drop)
  const target = add(add(at, right, pan), [0, 1, 0], -lift)
  return { position, target }
}
