/** Scroll-driven camera paths: keyframed poses with viewing pauses, shared by the tour and the hall. */

export type Vec3 = [number, number, number]

export interface Pose {
  position: Vec3
  target: Vec3
}

export interface ScrollPath {
  fov: number
  /** Camera keyframes; the camera and its look target follow two Catmull-Rom curves through them. */
  keys: Pose[]
  /** Keyframe index of each stop, in order. */
  stops: number[]
}

/** Share of each leg spent standing still at either end (the viewing pause). */
export const DWELL = 0.16

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1)
/** Zero velocity and acceleration at both ends, so the camera eases out of and into a stop. */
const smootherstep = (x: number) => x * x * x * (x * (x * 6 - 15) + 10)

/**
 * Scroll progress (0..1) to a position along the keyframes (fractional keyframe index).
 * Stops sit at even steps of progress; each leg pauses at both ends and eases in between.
 */
export function progressToKey(progress: number, stops: readonly number[]) {
  const legs = stops.length - 1
  const p = clamp01(Number.isFinite(progress) ? progress : 0) * legs
  const leg = Math.min(Math.floor(p), legs - 1)
  const t = clamp01((p - leg - DWELL) / (1 - 2 * DWELL))
  return stops[leg] + smootherstep(t) * (stops[leg + 1] - stops[leg])
}

/** Under reduced motion the tour cuts to the nearest stop instead of moving. */
export function nearestStopKey(progress: number, stops: readonly number[]) {
  const legs = stops.length - 1
  return stops[Math.round(clamp01(Number.isFinite(progress) ? progress : 0) * legs)]
}

/** Scroll progress of the stop at `index` out of `count`. */
export function stopProgress(index: number, count: number) {
  return index / (count - 1)
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t
  const t3 = t2 * t
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
}

function sampleCurve(points: readonly Vec3[], k: number): Vec3 {
  const last = points.length - 1
  const at = Math.min(Math.max(k, 0), last)
  const i = Math.min(Math.floor(at), last - 1)
  const t = at - i
  const p = (j: number) => points[Math.min(Math.max(j, 0), last)]
  const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)]
  return [0, 1, 2].map((n) => catmullRom(a[n], b[n], c[n], d[n], t)) as Vec3
}

/** Camera pose at a fractional keyframe index. Position and look target follow separate curves. */
export function samplePose(path: ScrollPath, k: number): Pose {
  return {
    position: sampleCurve(
      path.keys.map((key) => key.position),
      k,
    ),
    target: sampleCurve(
      path.keys.map((key) => key.target),
      k,
    ),
  }
}

export const poseAtProgress = (path: ScrollPath, progress: number) => samplePose(path, progressToKey(progress, path.stops))
