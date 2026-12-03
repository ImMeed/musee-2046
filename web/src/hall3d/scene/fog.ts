import { distance, wideFor } from '../camera'
import { HALL_CENTRE } from '../targets'
import type { Vec3 } from '../targets'

/** Narrowest screen we design for; its wide pose stands furthest back. */
const PORTRAIT_ASPECT = 0.5

/** Linear fog from the farthest wide pose: wings stay clear, only the back wall and pyramid fall into the night. */
export function hallFog(wallRadius: number, ceiling: number): { near: number; far: number } {
  const eye = wideFor(PORTRAIT_ASPECT).position
  const backFloor: Vec3 = [HALL_CENTRE[0], 0, HALL_CENTRE[2] - wallRadius]
  const backTop: Vec3 = [HALL_CENTRE[0], ceiling, HALL_CENTRE[2] - wallRadius]
  return { near: distance(eye, backFloor) * 0.75, far: distance(eye, backTop) + 10 }
}
