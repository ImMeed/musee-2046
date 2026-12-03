import type { DefiId } from '../defis/registry'

export type Vec3 = [number, number, number]

export interface Pose {
  position: Vec3
  target: Vec3
}

export const GLIDE_MS = 800
export const PARALLAX_MAX = (2 * Math.PI) / 180

/** Low, wide "standing in the doorway" view with a slight 3/4 angle. */
export const WIDE: Pose = { position: [1.8, 1.35, 7.4], target: [-0.4, 1.45, -2.5] }

/** Where each object stands in the room (its group origin). */
export const ANCHORS: Record<DefiId, Vec3> = {
  musee: [0, 0, -5.7],
  guard: [-4.3, 0, -2.4],
  terminal: [4.2, 0, -1.4],
  docagent: [-2.5, 0, 2.6],
  halloffame: [3.7, 2.9, -5.88],
  visitors: [-3.7, 2.9, -5.88],
}

/** The point the camera frames for each object, and how far it stands from it. */
const FOCUS: Record<DefiId, { point: Vec3; distance: number }> = {
  musee: { point: [0, 1.7, -5.7], distance: 5.2 },
  guard: { point: [-4.3, 1.4, -2.4], distance: 3.6 },
  terminal: { point: [4.2, 1.1, -1.4], distance: 2.6 },
  docagent: { point: [-2.5, 1.0, 2.6], distance: 2.6 },
  halloffame: { point: [3.7, 2.9, -5.88], distance: 3.8 },
  visitors: { point: [-3.7, 2.9, -5.88], distance: 3.8 },
}

/** Share of the framing distance the look target shifts right, so the object sits left of the drawer. */
const DRAWER_SHIFT = 0.28

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s]

export function distance(a: Vec3, b: Vec3) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

export function framePose(id: DefiId): Pose {
  const { point, distance: d } = FOCUS[id]
  const dx = WIDE.position[0] - point[0]
  const dz = WIDE.position[2] - point[2]
  const len = Math.hypot(dx, dz) || 1
  const back: Vec3 = [dx / len, 0, dz / len]
  const right: Vec3 = [-back[2], 0, back[0]]
  const position = add(add(point, scale(back, d)), [0, 0.15, 0])
  return { position, target: add(point, scale(right, d * DRAWER_SHIFT)) }
}

export function poseFor(id: DefiId | null): Pose {
  return id ? framePose(id) : WIDE
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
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

const BASE_FOV = 42
const MAX_FOV = 75
const MIN_HFOV = (66 * Math.PI) / 180

/** Vertical FOV that keeps the side objects in view on narrow (portrait) screens. */
export function fovFor(aspect: number) {
  if (!(aspect > 0)) return BASE_FOV
  const vfov = (2 * Math.atan(Math.tan(MIN_HFOV / 2) / aspect) * 180) / Math.PI
  return Math.min(Math.max(vfov, BASE_FOV), MAX_FOV)
}
