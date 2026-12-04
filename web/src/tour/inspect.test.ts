import { describe, expect, it } from 'vitest'
import { TOUR_EXHIBITS } from './exhibits'
import { FREE_SCREEN, inspectPose, subject } from './inspect'
import type { PanelLayout } from './inspect'
import { HALF_W, HALL } from './layout'
import type { Vec3 } from './layout'
import { buildPath } from './path'

const VIEWS: Record<string, { aspect: number; layout: PanelLayout }> = {
  desktop: { aspect: 16 / 9, layout: 'side' },
  laptop: { aspect: 1.6, layout: 'side' },
  tablet: { aspect: 0.75, layout: 'side' },
  phone: { aspect: 375 / 812, layout: 'bottom' },
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a)
  return [a[0] / l, a[1] / l, a[2] / l]
}
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

describe.each(Object.entries(VIEWS))('inspecting on %s', (_, { aspect, layout }) => {
  const path = buildPath(aspect)
  const tanV = Math.tan((path.fov * Math.PI) / 360)

  it.each(TOUR_EXHIBITS.map((e) => [e.id, e] as const))('%s fits beside the panel, square on', (_id, e) => {
    const { position, target } = inspectPose(path, e, layout, aspect)
    const { at, half, forward } = subject(path, e)
    const look = norm(sub(target, position))
    const right = norm(cross(look, [0, 1, 0]))
    const up = cross(right, look)
    const side = norm(cross(forward, [0, 1, 0]))
    const project = (p: Vec3) => {
      const v = sub(p, position)
      return [dot(v, right) / (dot(v, look) * tanV * aspect), dot(v, up) / (dot(v, look) * tanV)]
    }
    const free = FREE_SCREEN[layout]
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const corner: Vec3 = [at[0] + side[0] * half[0] * sx, at[1] + half[1] * sy, at[2] + side[2] * half[0] * sx]
        const [x, y] = project(corner)
        expect(Math.abs(x - free.centre[0])).toBeLessThanOrEqual(free.half[0] + 0.05)
        expect(Math.abs(y - free.centre[1])).toBeLessThanOrEqual(free.half[1] + 0.05)
      }
    }
    // Panning keeps the view parallel to the exhibit's axis, so pictures stay square.
    expect(Math.abs(dot([look[0], 0, look[2]], side))).toBeLessThan(1e-9)
    expect(Math.abs(position[0])).toBeLessThan(HALF_W - 0.75)
    expect(position[2]).toBeLessThan(HALL.front - 0.75)
    expect(position[2]).toBeGreaterThan(HALL.back + 0.75)
    expect(position[1]).toBeGreaterThan(1)
  })
})
