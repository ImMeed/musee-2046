import { describe, expect, it } from 'vitest'
import {
  GLIDE_MS,
  PARALLAX_MAX,
  WIDE,
  cubicBezier,
  damp,
  distance,
  easeGlide,
  fovFor,
  framePose,
  glideProgress,
  lerpPose,
  parallax,
  poseFor,
  wideFor,
} from './camera'
import type { Pose, Vec3 } from './camera'
import { ALL_TARGETS, HALL_CENTRE, positionOf, targetKey } from './targets'
import type { HallTarget } from './targets'

describe('easeGlide', () => {
  it('starts at 0, ends at 1 and is symmetric around the middle', () => {
    expect(easeGlide(0)).toBe(0)
    expect(easeGlide(1)).toBe(1)
    expect(easeGlide(0.5)).toBeCloseTo(0.5, 4)
    expect(easeGlide(0.2) + easeGlide(0.8)).toBeCloseTo(1, 4)
  })

  it('eases in and out', () => {
    expect(easeGlide(0.1)).toBeLessThan(0.1)
    expect(easeGlide(0.9)).toBeGreaterThan(0.9)
  })

  it('is monotonic', () => {
    let last = 0
    for (let x = 0; x <= 1; x += 0.01) {
      const y = easeGlide(x)
      expect(y).toBeGreaterThanOrEqual(last - 1e-9)
      last = y
    }
  })

  it('matches a linear bezier for the linear curve', () => {
    const linear = cubicBezier(0, 0, 1, 1)
    expect(linear(0.3)).toBeCloseTo(0.3, 4)
  })
})

describe('glideProgress', () => {
  it('clamps to 0..1 over the glide duration', () => {
    expect(glideProgress(-10)).toBe(0)
    expect(glideProgress(GLIDE_MS / 2)).toBeCloseTo(0.5, 4)
    expect(glideProgress(GLIDE_MS)).toBe(1)
    expect(glideProgress(GLIDE_MS * 3)).toBe(1)
  })
})

const height = (t: HallTarget) => framePose(t).target[1] - positionOf(t)[1]

describe('framePose', () => {
  it('frames every hall target on its own position, raised to its focus height', () => {
    for (const t of ALL_TARGETS) {
      const pose = framePose(t)
      const at = positionOf(t)
      for (const n of [...pose.position, ...pose.target]) expect(Number.isFinite(n)).toBe(true)
      expect(height(t)).toBeGreaterThanOrEqual(0)
      expect(height(t)).toBeLessThan(4.5)
      const reach = Math.hypot(pose.position[0] - at[0], pose.position[2] - at[2])
      expect(Math.hypot(pose.target[0] - at[0], pose.target[2] - at[2])).toBeLessThanOrEqual(reach * 0.3)
    }
  })

  it('aims at the sentinel head', () => {
    expect(framePose({ kind: 'defi', id: 'guard' }).target[1]).toBeCloseTo(4.2)
  })

  it('moves the camera closer to the target than the wide view', () => {
    for (const t of ALL_TARGETS) {
      const at = positionOf(t)
      expect(distance(framePose(t).position, at)).toBeLessThan(distance(WIDE.position, at))
    }
  })

  it('stands the camera inside the hall, nearer its centre than the target', () => {
    for (const t of ALL_TARGETS) {
      const [x, y, z] = framePose(t).position
      expect(y).toBeGreaterThan(0)
      expect(y).toBeLessThan(6)
      expect(Math.hypot(x - HALL_CENTRE[0], z - HALL_CENTRE[2])).toBeLessThan(9)
    }
  })

  it('poseFor(null) is the wide view', () => {
    const guard: HallTarget = { kind: 'defi', id: 'guard' }
    expect(poseFor(null)).toBe(WIDE)
    expect(poseFor(guard)).toEqual(framePose(guard))
  })

  it('ignores the exhibit id: a highlight is framed by its room pedestal', () => {
    expect(framePose({ kind: 'highlight', room: 'climat', exhibitId: 'a' })).toEqual(
      framePose({ kind: 'highlight', room: 'climat', exhibitId: 'b' }),
    )
  })
})

/** Whether `point` projects inside the view of a camera at `pose` (aspect, vertical FOV in degrees). */
function inFrustum(pose: Pose, fovDeg: number, aspect: number, point: Vec3) {
  const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const norm = (a: Vec3): Vec3 => {
    const l = Math.hypot(...a)
    return [a[0] / l, a[1] / l, a[2] / l]
  }
  const forward = norm(sub(pose.target, pose.position))
  const right = norm(cross(forward, [0, 1, 0]))
  const up = cross(right, forward)
  const rel = sub(point, pose.position)
  const depth = dot(rel, forward)
  if (depth <= 0) return false
  const tanV = Math.tan((fovDeg * Math.PI) / 360)
  return Math.abs(dot(rel, right) / depth) <= tanV * aspect && Math.abs(dot(rel, up) / depth) <= tanV
}

describe('wideFor', () => {
  it('pulls back on portrait screens', () => {
    const far = (p: Pose) => distance(p.position, HALL_CENTRE)
    expect(far(wideFor(0.5))).toBeGreaterThan(far(wideFor(16 / 9)))
    expect(wideFor(16 / 9)).toEqual(WIDE)
  })

  it('keeps every target and its focus height in view', () => {
    for (const aspect of [0.5, 0.75, 16 / 9]) {
      const pose = wideFor(aspect)
      for (const t of ALL_TARGETS) {
        const at = positionOf(t)
        const raised: Vec3 = [at[0], at[1] + height(t), at[2]]
        expect(inFrustum(pose, fovFor(aspect), aspect, at), `${targetKey(t)} @ ${aspect}`).toBe(true)
        expect(inFrustum(pose, fovFor(aspect), aspect, raised), `${targetKey(t)} raised @ ${aspect}`).toBe(true)
      }
    }
  })
})

describe('lerpPose', () => {
  it('interpolates position and target', () => {
    const to = framePose({ kind: 'defi', id: 'terminal' })
    expect(lerpPose(WIDE, to, 0)).toEqual(WIDE)
    expect(lerpPose(WIDE, to, 1)).toEqual(to)
    const mid = lerpPose(WIDE, to, 0.5)
    expect(mid.position[0]).toBeCloseTo((WIDE.position[0] + to.position[0]) / 2)
    expect(mid.target[2]).toBeCloseTo((WIDE.target[2] + to.target[2]) / 2)
  })
})

describe('damp', () => {
  it('approaches the goal and settles within ~150 ms at lambda 20', () => {
    expect(damp(1, 2, 20, 0)).toBe(1)
    const after = damp(1, 2, 20, 0.15)
    expect(after).toBeGreaterThan(1.94)
    expect(after).toBeLessThan(2)
  })
})

describe('parallax', () => {
  it('is zero at the centre and capped at ±2°', () => {
    const centre = parallax({ x: 0, y: 0 })
    expect(centre.yaw).toBeCloseTo(0)
    expect(centre.pitch).toBeCloseTo(0)
    const far = parallax({ x: 5, y: -5 })
    expect(Math.abs(far.yaw)).toBeCloseTo(PARALLAX_MAX)
    expect(Math.abs(far.pitch)).toBeLessThanOrEqual(PARALLAX_MAX)
  })
})

describe('fovFor', () => {
  it('keeps the base FOV on wide screens and widens it on portrait ones', () => {
    expect(fovFor(16 / 9)).toBe(42)
    expect(fovFor(0.5)).toBeGreaterThan(fovFor(1))
    expect(fovFor(0.2)).toBe(75)
    expect(fovFor(0)).toBe(42)
  })
})
