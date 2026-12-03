import { describe, expect, it } from 'vitest'
import { defis } from '../defis/registry'
import {
  ANCHORS,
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
} from './camera'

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

describe('framePose', () => {
  it('has an anchor and a framing for every défi', () => {
    for (const defi of defis) {
      expect(ANCHORS[defi.id]).toHaveLength(3)
      const pose = framePose(defi.id)
      for (const n of [...pose.position, ...pose.target]) expect(Number.isFinite(n)).toBe(true)
    }
  })

  it('moves the camera closer to the object than the wide view', () => {
    for (const defi of defis) {
      const anchor = ANCHORS[defi.id]
      expect(distance(framePose(defi.id).position, anchor)).toBeLessThan(distance(WIDE.position, anchor))
    }
  })

  it('stays inside the room', () => {
    for (const defi of defis) {
      const [x, y, z] = framePose(defi.id).position
      expect(Math.abs(x)).toBeLessThan(7)
      expect(y).toBeGreaterThan(0)
      expect(y).toBeLessThan(5)
      expect(Math.abs(z)).toBeLessThan(8)
    }
  })

  it('poseFor(null) is the wide view', () => {
    expect(poseFor(null)).toBe(WIDE)
    expect(poseFor('guard')).toEqual(framePose('guard'))
  })
})

describe('lerpPose', () => {
  it('interpolates position and target', () => {
    const to = framePose('terminal')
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
