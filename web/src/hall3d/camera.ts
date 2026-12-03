import type { DefiId } from '../defis/registry'
import { ALL_TARGETS, HALL_CENTRE, positionOf } from './targets'
import type { HallTarget, Vec3 } from './targets'

export type { Vec3 } from './targets'

export interface Pose {
  position: Vec3
  target: Vec3
}

export const GLIDE_MS = 800
export const PARALLAX_MAX = (2 * Math.PI) / 180

/** Where each object of the current scene stands (its group origin). */
export const ANCHORS: Record<DefiId, Vec3> = {
  musee: [0, 0, -5.7],
  guard: [-4.3, 0, -2.4],
  terminal: [4.2, 0, -1.4],
  docagent: [-2.5, 0, 2.6],
  halloffame: [3.7, 2.9, -5.88],
  visitors: [-3.7, 2.9, -5.88],
}

/** How high above its floor position the camera looks at a target, and from how far. */
function focusOf(t: HallTarget): { height: number; distance: number } {
  if (t.kind === 'wing') return { height: 2, distance: 5 }
  if (t.kind === 'highlight') return { height: 1.2, distance: 2.8 }
  if (t.id === 'guard') return { height: 4.2, distance: 6.5 }
  return { height: 1.4, distance: 3 }
}

/** Share of the framing distance the look target shifts right, so the object sits left of the drawer. */
const DRAWER_SHIFT = 0.28
const EYE_LIFT = 0.15

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s]

export function distance(a: Vec3, b: Vec3) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

/** The camera stands between the target and the hall centre; the centre (sentinel) is seen from the doorway. */
export function framePose(t: HallTarget): Pose {
  const { height, distance: d } = focusOf(t)
  const at = positionOf(t)
  const point: Vec3 = [at[0], at[1] + height, at[2]]
  const dx = HALL_CENTRE[0] - at[0]
  const dz = HALL_CENTRE[2] - at[2]
  const len = Math.hypot(dx, dz)
  const back: Vec3 = len > 1e-6 ? [dx / len, 0, dz / len] : [0, 0, 1]
  const right: Vec3 = [-back[2], 0, back[0]]
  const position = add(add(point, scale(back, d)), [0, EYE_LIFT, 0])
  return { position, target: add(point, scale(right, d * DRAWER_SHIFT)) }
}

const BASE_FOV = 42
const MAX_FOV = 75
const MIN_HFOV = (66 * Math.PI) / 180

/** Vertical FOV that keeps the side objects in view on narrow (portrait) screens. */
export function fovFor(aspect: number) {
  if (!(aspect > 0)) return BASE_FOV
  const vfov = (2 * Math.atan(Math.tan(MIN_HFOV / 2) / aspect) * 180) / Math.PI
  return Math.min(Math.max(vfov, BASE_FOV), MAX_FOV)
}

const WIDE_EYE = 2.4
const WIDE_LOOK: Vec3 = [0, 1.8, -7]
const WIDE_MIN_BACK = 10
const WIDE_MAX_BACK = 40
const WIDE_STEP = 0.25
const WIDE_MARGIN = 0.92

const widePose = (back: number): Pose => ({
  position: [HALL_CENTRE[0], WIDE_EYE, HALL_CENTRE[2] + back],
  target: WIDE_LOOK,
})

const FIT_POINTS: Vec3[] = ALL_TARGETS.flatMap((t) => {
  const at = positionOf(t)
  return [at, [at[0], at[1] + focusOf(t).height, at[2]]]
})

function fits(pose: Pose, aspect: number, points: Vec3[]) {
  const [px, py, pz] = pose.position
  const f: Vec3 = [pose.target[0] - px, pose.target[1] - py, pose.target[2] - pz]
  const fl = Math.hypot(...f)
  const fwd = scale(f, 1 / fl)
  const rl = Math.hypot(fwd[2], fwd[0])
  const right: Vec3 = [-fwd[2] / rl, 0, fwd[0] / rl]
  const up: Vec3 = [
    right[1] * fwd[2] - right[2] * fwd[1],
    right[2] * fwd[0] - right[0] * fwd[2],
    right[0] * fwd[1] - right[1] * fwd[0],
  ]
  const tanV = Math.tan((fovFor(aspect) * Math.PI) / 360) * WIDE_MARGIN
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  return points.every((p) => {
    const rel: Vec3 = [p[0] - px, p[1] - py, p[2] - pz]
    const depth = dot(rel, fwd)
    return depth > 0 && Math.abs(dot(rel, right)) <= tanV * aspect * depth && Math.abs(dot(rel, up)) <= tanV * depth
  })
}

/** Doorway view of the whole hall, pulled back until every target fits the screen's aspect. */
export function wideFor(aspect: number): Pose {
  const a = aspect > 0 ? aspect : 16 / 9
  let back = WIDE_MIN_BACK
  while (back < WIDE_MAX_BACK && !fits(widePose(back), a, FIT_POINTS)) back += WIDE_STEP
  return widePose(back)
}

export const WIDE: Pose = wideFor(16 / 9)

export function poseFor(t: HallTarget | null): Pose {
  return t ? framePose(t) : WIDE
}

const lerp = (a: number, b: number, t: number) => a * (1 - t) + b * t
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]

export function lerpPose(from: Pose, to: Pose, t: number): Pose {
  return { position: lerp3(from.position, to.position, t), target: lerp3(from.target, to.target, t) }
}

/** CSS cubic-bezier(x1, y1, x2, y2) as a function of progress 0..1. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const coord = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t ** 2 * (1 - t) + t ** 3
  return (x: number) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    let lo = 0
    let hi = 1
    let t = x
    for (let i = 0; i < 30; i++) {
      const cx = coord(x1, x2, t)
      if (Math.abs(cx - x) < 1e-6) break
      if (cx < x) lo = t
      else hi = t
      t = (lo + hi) / 2
    }
    return coord(y1, y2, t)
  }
}

/** Same curve as the `ease-glide` token. */
export const easeGlide = cubicBezier(0.65, 0, 0.35, 1)

/** Glide progress (0..1, eased) after `elapsedMs`. */
export function glideProgress(elapsedMs: number, durationMs = GLIDE_MS) {
  return easeGlide(Math.min(Math.max(elapsedMs / durationMs, 0), 1))
}

/** Frame-rate independent exponential approach of `goal`. */
export function damp(current: number, goal: number, lambda: number, dtSeconds: number) {
  return goal + (current - goal) * Math.exp(-lambda * dtSeconds)
}

/** Head turn for a pointer in normalized device coordinates (-1..1), capped at ±2°. */
export function parallax(pointer: { x: number; y: number }) {
  const clamp = (v: number) => Math.min(Math.max(v, -1), 1)
  return { yaw: -clamp(pointer.x) * PARALLAX_MAX, pitch: clamp(pointer.y) * PARALLAX_MAX * 0.5 }
}
