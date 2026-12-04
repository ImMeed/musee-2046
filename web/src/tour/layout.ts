/** Hall dimensions and exhibit placements, in metres. +z points back to the entrance, -z down the hall. */

export type Vec3 = [number, number, number]

export const COLORS = {
  panel: '#8f9196',
  backing: '#121418',
  floor: '#4a4d53',
  ceiling: '#2a2d33',
  /** Light strips: tone mapped, so they read as bright rather than clipped white. */
  glow: '#c8d2dc',
  accent: '#6fe0db',
}

export const PANEL = 2.04
export const HALL = {
  /** Five panels across, ten along. */
  width: PANEL * 5,
  front: 7.4,
  back: 7.4 - PANEL * 10,
  height: 5.2,
}
export const HALF_W = HALL.width / 2

export const EYE = 1.65
export const PICTURE_Y = 1.8
export const PICTURE_H = 1.5
/** Frame border around a picture. */
export const FRAME = 0.07
/** Distance from the wall surface to the picture face. */
export const HANG = 0.12

export const PLINTH = { at: [0, 0, -4.6] as Vec3, width: 1.25, height: 0.95 }
/** The object is scaled so its largest side measures this. */
export const OBJECT_SIZE = 1.7
export const OBJECT_CENTRE: Vec3 = [PLINTH.at[0], PLINTH.height + 0.45, PLINTH.at[2]]

export type Wall = 'left' | 'right'

export interface PicturePlacement {
  wall: Wall
  /** Position along the hall (z). */
  z: number
}

export const PICTURES: Record<'first' | 'second', PicturePlacement> = {
  first: { wall: 'left', z: -0.6 },
  second: { wall: 'right', z: -9.2 },
}

/** Centre of a picture's face and the direction it faces. */
export function pictureFrame(p: PicturePlacement): { centre: Vec3; normal: Vec3 } {
  const side = p.wall === 'left' ? -1 : 1
  return { centre: [side * (HALF_W - HANG), PICTURE_Y, p.z], normal: [-side, 0, 0] }
}
