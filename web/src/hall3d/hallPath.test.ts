import { describe, expect, it } from 'vitest'
import { poseAtProgress } from '../motion/path'
import { WALL_RADIUS } from './scene/Architecture'
import { HALL_STOPS, focusPose, hallPath, stopOf, wingStop } from './hallPath'
import { ALL_TARGETS, HALL_CENTRE, PEDESTAL_POSITIONS, WING_POSITIONS, positionOf } from './targets'
import type { Vec3 } from './targets'

const ASPECTS = { desktop: 16 / 9, laptop: 1.6, tablet: 0.75, phone: 375 / 812 }
const flat = (p: Vec3) => Math.hypot(p[0] - HALL_CENTRE[0], p[2] - HALL_CENTRE[2])
const yaw = (p: { position: Vec3; target: Vec3 }) =>
  Math.atan2(p.target[0] - p.position[0], p.target[2] - p.position[2])

describe.each(Object.entries(ASPECTS))('hall path on %s', (_, aspect) => {
  const path = hallPath(aspect)
  const samples = Array.from({ length: 1201 }, (_, i) => i / 1200)

  it('has one stop per wing after the doorway view', () => {
    expect(path.stops).toHaveLength(HALL_STOPS.length)
    HALL_STOPS.slice(1).forEach((room, i) => {
      const pose = poseAtProgress(path, (i + 1) / (HALL_STOPS.length - 1))
      expect(pose.position[0]).toBeCloseTo(wingStop(room as never).position[0])
      expect(pose.target[2]).toBeCloseTo(WING_POSITIONS[room as keyof typeof WING_POSITIONS][2])
    })
  })

  it('keeps clear of the sentinel and stays inside the hall once in it', () => {
    for (const p of samples) {
      const { position } = poseAtProgress(path, p)
      expect(flat(position)).toBeGreaterThan(1.6)
      if (p > 1 / (HALL_STOPS.length - 1)) expect(flat(position)).toBeLessThan(WALL_RADIUS - 1.5)
      expect(position[1]).toBeGreaterThan(1.2)
    }
  })

  it('never whips round: at most 3° of turn per 1/1200 of scroll', () => {
    let last = yaw(poseAtProgress(path, 0))
    for (const p of samples) {
      const now = yaw(poseAtProgress(path, p))
      let d = Math.abs(now - last)
      if (d > Math.PI) d = 2 * Math.PI - d
      expect(d).toBeLessThan((3 * Math.PI) / 180)
      last = now
    }
  })
})

describe('focus', () => {
  it('wings and highlights are seen from their wing stop, défis from where the camera is', () => {
    for (const t of ALL_TARGETS) {
      if (t.kind === 'defi') expect(stopOf(t)).toBeNull()
      else expect(HALL_STOPS[stopOf(t)!]).toBe(t.room)
    }
  })

  it('raises the target above a bottom panel instead of shifting it aside', () => {
    for (const t of ALL_TARGETS) {
      const side = focusPose(t, 'side', 16 / 9)
      const bottom = focusPose(t, 'bottom', 16 / 9)
      expect(bottom.position).toEqual(side.position)
      expect(bottom.target[1]).toBeLessThan(side.target[1])
    }
  })

  it('keeps the inspected object left of a side panel, inside the screen', () => {
    for (const aspect of [16 / 9, 1.6, 1.2]) {
    const tanH = Math.tan((hallPath(aspect).fov * Math.PI) / 360) * aspect
    for (const t of ALL_TARGETS) {
      const pose = focusPose(t, 'side', aspect)
      const at = positionOf(t)
      const look = [pose.target[0] - pose.position[0], pose.target[2] - pose.position[2]]
      const obj = [at[0] - pose.position[0], at[2] - pose.position[2]]
      const ndc = (look[0] * obj[1] - look[1] * obj[0]) / (look[0] * obj[0] + look[1] * obj[1]) / tanH
      expect(ndc).toBeGreaterThan(-0.6)
      expect(ndc).toBeLessThan(0)
    }
    }
  })
})

describe('défi framing', () => {
  const defis = ALL_TARGETS.filter((t) => t.kind === 'defi' && t.id !== 'guard')
  const obstacles = [...Object.values(PEDESTAL_POSITIONS), ...Object.values(WING_POSITIONS)]

  it('keeps every showcase and wing piece out of the line of sight', () => {
    for (const t of defis) {
      const { position: p } = focusPose(t, 'side', 16 / 9)
      const at = positionOf(t)
      const [vx, vz] = [at[0] - p[0], at[2] - p[2]]
      const len2 = vx * vx + vz * vz
      for (const o of obstacles) {
        const k = ((o[0] - p[0]) * vx + (o[2] - p[2]) * vz) / len2
        if (k <= 0 || k >= 1) continue
        expect(Math.hypot(o[0] - (p[0] + k * vx), o[2] - (p[2] + k * vz))).toBeGreaterThan(1)
      }
    }
  })

  it('stands the camera inside the hall', () => {
    for (const t of defis) expect(flat(focusPose(t, 'side', 16 / 9).position)).toBeLessThan(WALL_RADIUS - 1.5)
  })
})
