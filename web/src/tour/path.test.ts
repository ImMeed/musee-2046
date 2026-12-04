import { describe, expect, it } from 'vitest'
import { HALF_W, HALL, OBJECT_CENTRE, PICTURES, PLINTH, pictureFrame } from './layout'
import type { Vec3 } from './layout'
import {
  DWELL,
  buildPath,
  nearestStopKey,
  poseAtProgress,
  progressToKey,
  samplePose,
  stopProgress,
  tourFov,
} from './path'

const ASPECTS = { desktop: 16 / 9, laptop: 1.6, tablet: 0.75, phone: 375 / 812 }

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const len = (v: Vec3) => Math.hypot(...v)
const angle = (a: Vec3, b: Vec3) => {
  const cos = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b))
  return Math.acos(Math.min(Math.max(cos, -1), 1))
}
const samples = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n)

describe('progressToKey', () => {
  const stops = [0, 2, 5, 8]

  it('lands exactly on each stop at its scroll progress', () => {
    stops.forEach((key, i) => expect(progressToKey(stopProgress(i), stops)).toBe(key))
  })

  it('clamps out-of-range and invalid progress to the ends', () => {
    expect(progressToKey(-0.5, stops)).toBe(0)
    expect(progressToKey(1.7, stops)).toBe(8)
    expect(progressToKey(Number.NaN, stops)).toBe(0)
  })

  it('never moves backwards as the page scrolls down', () => {
    let previous = -Infinity
    for (const p of samples(2000)) {
      const k = progressToKey(p, stops)
      expect(k).toBeGreaterThanOrEqual(previous)
      previous = k
    }
  })

  it('holds still near each stop (the viewing pause)', () => {
    const leg = 1 / (stops.length - 1)
    const pause = DWELL * leg * 0.95
    stops.forEach((key, i) => {
      const at = stopProgress(i)
      if (i > 0) expect(progressToKey(at - pause, stops)).toBeCloseTo(key, 6)
      if (i < stops.length - 1) expect(progressToKey(at + pause, stops)).toBeCloseTo(key, 6)
    })
  })

  it('moves continuously, without jumps', () => {
    const step = 1 / 4000
    let max = 0
    for (let p = 0; p < 1; p += step) max = Math.max(max, progressToKey(p + step, stops) - progressToKey(p, stops))
    expect(max).toBeLessThan(0.02)
  })
})

describe('nearestStopKey', () => {
  it('snaps to the closest stop', () => {
    const stops = [0, 2, 5, 8]
    expect(nearestStopKey(0.1, stops)).toBe(0)
    expect(nearestStopKey(0.3, stops)).toBe(2)
    expect(nearestStopKey(0.55, stops)).toBe(5)
    expect(nearestStopKey(0.95, stops)).toBe(8)
  })
})

describe('tourFov', () => {
  it('is 40° on wide screens and opens up, capped, on narrow ones', () => {
    expect(tourFov(16 / 9)).toBe(40)
    expect(tourFov(0.75)).toBeGreaterThan(55)
    expect(tourFov(0.2)).toBe(68)
    expect(tourFov(0)).toBe(40)
  })
})

describe.each(Object.entries(ASPECTS))('tour path on a %s screen', (_, aspect) => {
  const path = buildPath(aspect)
  const along = samples(1200).map((p) => poseAtProgress(path, p))

  it('stays inside the hall, clear of the walls, floor and ceiling', () => {
    for (const { position: [x, y, z] } of along) {
      expect(Math.abs(x)).toBeLessThan(HALF_W - 0.8)
      expect(z).toBeLessThan(HALL.front - 0.8)
      expect(z).toBeGreaterThan(HALL.back + 0.8)
      expect(y).toBeGreaterThan(1.3)
      expect(y).toBeLessThan(2.2)
    }
  })

  it('keeps clear of the plinth and the object', () => {
    for (const { position } of along) {
      expect(Math.hypot(position[0] - PLINTH.at[0], position[2] - PLINTH.at[2])).toBeGreaterThan(2)
    }
  })

  it('never whips round: the view turns at most 3° per 1/1200 of the scroll', () => {
    for (let i = 1; i < along.length; i++) {
      const before = sub(along[i - 1].target, along[i - 1].position)
      const after = sub(along[i].target, along[i].position)
      expect((angle(before, after) * 180) / Math.PI).toBeLessThan(3)
    }
  })

  it('frames each exhibit head-on at its stop', () => {
    const [, first, object, second] = path.stops.map((k) => samplePose(path, k))
    const near = (a: Vec3, b: Vec3) => a.forEach((n, i) => expect(n).toBeCloseTo(b[i], 9))
    near(first.target, pictureFrame(PICTURES.first).centre)
    near(second.target, pictureFrame(PICTURES.second).centre)
    near(object.target, OBJECT_CENTRE)
    for (const [pose, picture] of [
      [first, PICTURES.first],
      [second, PICTURES.second],
    ] as const) {
      const [dx, , dz] = sub(pose.target, pose.position)
      expect((angle([dx, 0, dz], [-pictureFrame(picture).normal[0], 0, 0]) * 180) / Math.PI).toBeLessThan(1)
    }
  })

  it('has nothing between the camera and a picture at its stop', () => {
    for (const k of [path.stops[1], path.stops[3]]) {
      const { position, target } = samplePose(path, k)
      for (let t = 0; t <= 1; t += 0.02) {
        const x = position[0] + (target[0] - position[0]) * t
        const z = position[2] + (target[2] - position[2]) * t
        expect(Math.hypot(x - PLINTH.at[0], z - PLINTH.at[2])).toBeGreaterThan(PLINTH.width)
      }
    }
  })
})
