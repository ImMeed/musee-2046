import { describe, expect, it } from 'vitest'
import { getPlanetAppearance } from '../../p2p/planets'
import type { SolarVisitorPlanet } from '../../shared/solarPresence'
import {
  describePlanetBadge,
  LEAVE_MS,
  phaseOf,
  planetVisualSize,
  pruneLeftOrbitEntries,
  reconcileOrbitEntries,
  visitorOrbit,
} from './solarOrbits'

function visitor(
  sessionId: string,
  planetName: string,
  opts: Partial<Pick<SolarVisitorPlanet, 'self' | 'duplicate' | 'resolved' | 'joinedAt'>> = {},
): SolarVisitorPlanet {
  return {
    sessionId,
    planetName,
    joinedAt: opts.joinedAt ?? 100,
    self: opts.self ?? false,
    recordId: `planete-${sessionId}`,
    appearance: getPlanetAppearance(planetName),
    duplicate: opts.duplicate ?? false,
    resolved: opts.resolved ?? false,
  }
}

describe('visitorOrbit & planetVisualSize', () => {
  it('assigns base rings first and expands cleanly beyond the base array', () => {
    expect(visitorOrbit(0)).toBe(9)
    expect(visitorOrbit(1)).toBe(13.5)
    expect(visitorOrbit(10)).toBe(9 + 5.0)
  })

  it('enforces a minimum visible planet radius of 1.05', () => {
    expect(planetVisualSize(0.55)).toBe(1.05)
    expect(planetVisualSize(0.7)).toBe(1.05)
    expect(planetVisualSize(1.3)).toBeCloseTo(1.755)
  })
})

describe('phaseOf', () => {
  it('places self planets inside the unobstructed [4.95, 5.85] lower-right panoramic sky bay', () => {
    for (const id of ['tab-a', 'tab-b', 'session-123', 'local-xyz', '']) {
      const angle = phaseOf(id, true)
      expect(angle).toBeGreaterThanOrEqual(4.95)
      expect(angle).toBeLessThanOrEqual(5.85)
    }
  })

  it('deterministically distributes remote peers across [0, 2π)', () => {
    const a1 = phaseOf('peer-1', false)
    const a2 = phaseOf('peer-1', false)
    const b = phaseOf('peer-2', false)
    expect(a1).toBe(a2)
    expect(a1).toBeGreaterThanOrEqual(0)
    expect(a1).toBeLessThan(Math.PI * 2)
    expect(b).not.toBe(a1)
  })
})

describe('reconcileOrbitEntries & pruneLeftOrbitEntries', () => {
  it('reconciles empty list to empty (sun only)', () => {
    expect(reconcileOrbitEntries([], [], false, 1000)).toEqual([])
  })

  it('keeps existing orbit slots stable, fades leaving peers, and reuses freed slots after LEAVE_MS', () => {
    const me = visitor('s-me', 'Europa', { self: true })
    const peer1 = visitor('s-1', 'Titan')
    const peer2 = visitor('s-2', 'Io')

    const step1 = reconcileOrbitEntries([], [me, peer1, peer2], false, 1000)
    expect(step1.map((e) => [e.visitor.sessionId, e.slot, e.leaving])).toEqual([
      ['s-me', 0, false],
      ['s-1', 1, false],
      ['s-2', 2, false],
    ])

    // peer1 leaves: me keeps 0, peer2 keeps 2, peer1 marks leaving on slot 1.
    const step2 = reconcileOrbitEntries(step1, [me, peer2], false, 1100)
    expect(step2.map((e) => [e.visitor.sessionId, e.slot, e.leaving, e.leavingAt])).toEqual([
      ['s-me', 0, false, undefined],
      ['s-1', 1, true, 1100],
      ['s-2', 2, false, undefined],
    ])

    // Before LEAVE_MS, peer1 still holds slot 1 so a newcomer takes slot 3, preserving identity when nothing prunes.
    expect(pruneLeftOrbitEntries(step2, 1100 + LEAVE_MS - 1)).toBe(step2)
    const newcomerBeforePrune = visitor('s-3', 'Charon')
    const step3 = reconcileOrbitEntries(step2, [me, peer2, newcomerBeforePrune], false, 1200)
    expect(step3.find((e) => e.visitor.sessionId === 's-3')?.slot).toBe(3)

    // After LEAVE_MS, leaving entry prunes and frees slot 1 for subsequent joiners.
    const pruned = pruneLeftOrbitEntries(step3, 1100 + LEAVE_MS)
    expect(pruned.map((e) => e.visitor.sessionId)).toEqual(['s-me', 's-2', 's-3'])

    const nextJoiner = visitor('s-4', 'Phobos')
    const step4 = reconcileOrbitEntries(pruned, [me, peer2, newcomerBeforePrune, nextJoiner], false, 2000)
    expect(step4.find((e) => e.visitor.sessionId === 's-4')?.slot).toBe(1)
  })

  it('drops departing planets immediately under reduced motion', () => {
    const me = visitor('s-me', 'Europa', { self: true })
    const peer1 = visitor('s-1', 'Titan')
    const initial = reconcileOrbitEntries([], [me, peer1], true, 1000)
    const afterLeave = reconcileOrbitEntries(initial, [me], true, 1100)
    expect(afterLeave).toHaveLength(1)
    expect(afterLeave[0]?.visitor.sessionId).toBe('s-me')
  })
})

describe('describePlanetBadge', () => {
  it('highlights self, duplicates, resolved duplicates, and plain peers accurately', () => {
    expect(describePlanetBadge(visitor('1', 'Europa', { self: true }))).toEqual({
      tag: '★ VOUS',
      name: 'Europa',
      accent: '#7cf7f0',
      prominent: true,
    })
    expect(describePlanetBadge(visitor('2', 'Europa', { duplicate: true }))).toEqual({
      tag: 'DOUBLON',
      name: 'Europa',
      accent: '#ffb347',
      prominent: false,
    })
    expect(describePlanetBadge(visitor('3', 'Europa', { self: true, duplicate: true }))).toEqual({
      tag: '★ VOUS · DOUBLON',
      name: 'Europa',
      accent: '#ffb347',
      prominent: true,
    })
    expect(describePlanetBadge(visitor('4', 'Europa', { duplicate: true, resolved: true }))).toEqual({
      tag: 'CORRIGÉ',
      name: 'Europa',
      accent: '#8a8f9c',
      prominent: false,
    })
    expect(describePlanetBadge(visitor('5', 'Titan'))).toEqual({
      tag: null,
      name: 'Titan',
      accent: '#5ee6e0',
      prominent: false,
    })
  })
})
