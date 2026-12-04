import { describe, expect, it } from 'vitest'
import { ROOM_IDS } from '../shared/types'
import {
  ALL_TARGETS,
  DEFI_POSITIONS,
  HALL_CENTRE,
  PEDESTAL_POSITIONS,
  WING_POSITIONS,
  positionOf,
  targetKey,
} from './targets'

const flat = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[2] - b[2])

describe('targetKey', () => {
  it('names each kind of target', () => {
    expect(targetKey({ kind: 'defi', id: 'guard' })).toBe('defi:guard')
    expect(targetKey({ kind: 'wing', room: 'espace' })).toBe('wing:espace')
    expect(targetKey({ kind: 'highlight', room: 'espace', exhibitId: 'x-1' })).toBe('highlight:espace')
  })

  it('is unique across the 15 hall targets', () => {
    expect(ALL_TARGETS).toHaveLength(15)
    expect(new Set(ALL_TARGETS.map(targetKey)).size).toBe(15)
  })
})

describe('layout', () => {
  it('puts the five arches on a half-ring of radius 7.5 behind the sentinel, -70° to +70°', () => {
    const angles = ROOM_IDS.map((room) => {
      const [x, , z] = WING_POSITIONS[room]
      expect(flat(WING_POSITIONS[room], HALL_CENTRE)).toBeCloseTo(7.5)
      expect(z).toBeLessThan(HALL_CENTRE[2])
      return (Math.atan2(x - HALL_CENTRE[0], HALL_CENTRE[2] - z) * 180) / Math.PI
    })
    expect(angles[0]).toBeCloseTo(-70)
    expect(angles[angles.length - 1]).toBeCloseTo(70)
    for (let i = 1; i < angles.length; i++) expect(angles[i]).toBeGreaterThan(angles[i - 1])
  })

  it("stands each pedestal in front of its wing, off to the visitor's right so the piece stays visible", () => {
    for (const room of ROOM_IDS) {
      const w = WING_POSITIONS[room]
      const p = PEDESTAL_POSITIONS[room]
      expect(flat(p, HALL_CENTRE)).toBeCloseTo(5.5)
      const out = [(w[0] - HALL_CENTRE[0]) / 7.5, (w[2] - HALL_CENTRE[2]) / 7.5]
      const side = (p[0] - HALL_CENTRE[0]) * -out[1] + (p[2] - HALL_CENTRE[2]) * out[0]
      expect(side).toBeGreaterThan(1)
    }
  })

  it('puts the sentinel at the hall centre and the other défis between the arches', () => {
    expect(DEFI_POSITIONS.guard).toEqual(HALL_CENTRE)
    const wingXs = ROOM_IDS.map((room) => WING_POSITIONS[room][0])
    for (const id of ['terminal', 'docagent', 'halloffame', 'visitors'] as const) {
      const [x] = DEFI_POSITIONS[id]
      expect(wingXs.some((w) => Math.abs(w - x) < 0.5)).toBe(false)
      expect(x).toBeGreaterThan(Math.min(...wingXs))
      expect(x).toBeLessThan(Math.max(...wingXs))
    }
  })

  it('keeps every target apart from the others', () => {
    for (const a of ALL_TARGETS)
      for (const b of ALL_TARGETS)
        if (a !== b) expect(flat(positionOf(a), positionOf(b))).toBeGreaterThan(1)
  })
})
