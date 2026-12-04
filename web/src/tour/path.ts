import { EYE, HALL, OBJECT_CENTRE, OBJECT_SIZE, PICTURE_H, FRAME, pictureFrame, PICTURES } from './layout'
import type { Vec3 } from './layout'
import { stopProgress as progressOfStop } from '../motion/path'
import type { Pose, ScrollPath } from '../motion/path'

export type { Pose } from '../motion/path'
export { DWELL, nearestStopKey, poseAtProgress, progressToKey, samplePose } from '../motion/path'

export type StopId = 'entrance' | 'first' | 'object' | 'second'
export const STOP_IDS: StopId[] = ['entrance', 'first', 'object', 'second']

export type TourPath = ScrollPath

const rad = (deg: number) => (deg * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI

/** Vertical FOV: 40° on wide screens, opened up to keep ~56° across on narrow ones. */
export function tourFov(aspect: number) {
  const a = aspect > 0 ? aspect : 16 / 9
  return Math.min(Math.max(deg(2 * Math.atan(Math.tan(rad(56) / 2) / a)), 40), 68)
}

/** Distance at which an object `w` wide and `h` tall fills about 60 % of the view height and fits across. */
function fitDistance(w: number, h: number, fov: number, aspect: number) {
  const tanV = Math.tan(rad(fov) / 2)
  const tanH = tanV * aspect
  return Math.max((h * 1.65) / 2 / tanV, (w * 1.18) / 2 / tanH, 2.6)
}

const PICTURE_W = 2.6
const MIN_WALL_GAP = 0.9

/** Builds the tour for a screen aspect: entrance → first picture → arc round the object → second picture. */
export function buildPath(aspect: number): TourPath {
  const a = aspect > 0 ? aspect : 16 / 9
  const fov = tourFov(a)
  const frameH = PICTURE_H + 2 * FRAME

  const look = (p: { centre: Vec3; normal: Vec3 }, d: number): Pose => {
    const reach = Math.min(d, HALL.width - MIN_WALL_GAP - 0.12)
    return {
      position: [p.centre[0] + p.normal[0] * reach, EYE, p.centre[2]],
      target: p.centre,
    }
  }
  const pictureDistance = fitDistance(PICTURE_W + 2 * FRAME, frameH, fov, a)
  const first = look(pictureFrame(PICTURES.first), pictureDistance)
  const second = look(pictureFrame(PICTURES.second), pictureDistance)

  const orbit = Math.max(fitDistance(OBJECT_SIZE, OBJECT_SIZE * 0.75, fov, a), 2.8)
  const [ox, , oz] = OBJECT_CENTRE
  const around = (angle: number, y: number): Pose => ({
    position: [ox + orbit * Math.sin(rad(angle)), y, oz + orbit * Math.cos(rad(angle))],
    target: OBJECT_CENTRE,
  })

  const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as Vec3
  // The arc passes the object's left side, front to back, so it ends already facing the second picture.
  const arcIn = around(-20, 1.72)
  const arcOut = around(-100, 1.68)
  const keys: Pose[] = [
    { position: [0, 1.72, 6.2], target: [0, 1.45, OBJECT_CENTRE[2]] },
    { position: [-0.45, 1.7, 2.6], target: [-3.2, 1.65, -0.2] },
    first,
    { position: lerp3(first.position, arcIn.position, 0.5), target: [-2.6, 1.55, -3.6] },
    arcIn,
    around(-38, 1.62),
    arcOut,
    { position: lerp3(arcOut.position, second.position, 0.5), target: [3.6, 1.72, -8.0] },
    second,
  ]
  return { fov, keys, stops: [0, 2, 5, 8] }
}

/** Scroll progress of a tour stop. */
export const stopProgress = (index: number) => progressOfStop(index, STOP_IDS.length)
