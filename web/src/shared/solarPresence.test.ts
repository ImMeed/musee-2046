import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getPlanetAppearance, type PlanetSession } from '../p2p/planets'
import {
  clearResolvedDuplicates,
  closePlanetDetective,
  dismissSolarNotification,
  getSolarState,
  getSolarVisitors,
  MAX_SOLAR_NOTIFICATIONS,
  openPlanetDetective,
  removeLastSimulatedPlanet,
  replayDuplicatePlanet,
  resetSolarPresence,
  setResolvedDuplicateIds,
  SOLAR_NOTIFICATION_MS,
  syncLivePlanetSessions,
  useSolarState,
  useSolarVisitors,
} from './solarPresence'

const session = (sessionId: string, planetName: string, joinedAt: number, self = false): PlanetSession => ({
  sessionId,
  planetName,
  joinedAt,
  self,
})

const me = session('s-me', 'Europa', 100, true)
const titan = session('s-titan', 'Titan', 200)
const europaTwin = session('s-twin', 'Europa', 300)

beforeEach(() => {
  vi.useFakeTimers()
  resetSolarPresence()
})

afterEach(() => {
  resetSolarPresence()
  vi.useRealTimers()
})

describe('état initial', () => {
  it('ne contient aucune planète ni notification', () => {
    const state = getSolarState()
    expect(state.liveSessions).toEqual([])
    expect(state.simulatedSessions).toEqual([])
    expect(state.notifications).toEqual([])
    expect(state.detectiveOpen).toBe(false)
    expect(state.p2pState).toBe('idle')
    expect(getSolarVisitors()).toEqual([])
  })
})

describe('syncLivePlanetSessions', () => {
  it('annonce sa propre arrivée', () => {
    syncLivePlanetSessions([me], 'searching')
    const [notification] = getSolarState().notifications
    expect(notification).toMatchObject({
      kind: 'join',
      planetName: 'Europa',
      color: getPlanetAppearance('Europa').color,
      self: true,
      duplicate: false,
      simulated: false,
    })
    expect(getSolarState().p2pState).toBe('searching')
  })

  it('annonce les arrivées et les départs par sessionId', () => {
    syncLivePlanetSessions([me], 'searching')
    syncLivePlanetSessions([me, titan], 'connected')
    expect(getSolarState().notifications.map((n) => [n.kind, n.planetName])).toEqual([
      ['join', 'Europa'],
      ['join', 'Titan'],
    ])
    syncLivePlanetSessions([me], 'searching')
    const last = getSolarState().notifications.at(-1)
    expect(last).toMatchObject({ kind: 'leave', planetName: 'Titan', self: false })
    expect(getSolarState().liveSessions).toEqual([me])
  })

  it('ne notifie rien quand seules les références changent', () => {
    syncLivePlanetSessions([me, titan], 'connected')
    const before = getSolarState().notifications.length
    syncLivePlanetSessions([{ ...me }, { ...titan }], 'connected')
    expect(getSolarState().notifications).toHaveLength(before)
  })

  it('met à jour l’état P2P sans notification', () => {
    syncLivePlanetSessions([me], 'searching')
    syncLivePlanetSessions([me], 'offline')
    expect(getSolarState().p2pState).toBe('offline')
    expect(getSolarState().notifications).toHaveLength(1)
  })

  it('signale un doublon de nom à l’arrivée', () => {
    syncLivePlanetSessions([me, titan], 'connected')
    syncLivePlanetSessions([me, titan, europaTwin], 'connected')
    expect(getSolarState().notifications.at(-1)).toMatchObject({ kind: 'join', planetName: 'Europa', duplicate: true })
  })
})

describe('visiteurs calculés', () => {
  it('trie par arrivée puis par sessionId et marque les doublons', () => {
    syncLivePlanetSessions([europaTwin, titan, me], 'connected')
    const visitors = getSolarVisitors()
    expect(visitors.map((v) => [v.recordId, v.sessionId, v.duplicate])).toEqual([
      ['planete-a', 's-me', false],
      ['planete-b', 's-titan', false],
      ['planete-c', 's-twin', true],
    ])
    expect(visitors[0]!.appearance).toEqual(getPlanetAppearance('Europa'))
  })

  it('départage deux arrivées simultanées par sessionId', () => {
    syncLivePlanetSessions([session('b', 'Io', 5), session('a', 'Io', 5)], 'connected')
    expect(getSolarVisitors().map((v) => [v.sessionId, v.duplicate])).toEqual([
      ['a', false],
      ['b', true],
    ])
  })

  it('garde la même référence tant que les planètes ne changent pas', () => {
    syncLivePlanetSessions([me], 'searching')
    const first = getSolarVisitors()
    openPlanetDetective()
    dismissSolarNotification(getSolarState().notifications[0]!.id)
    expect(getSolarVisitors()).toBe(first)
  })
})

describe('doublon rejoué', () => {
  it('ajoute une copie simulée de sa planète et l’annonce comme doublon', () => {
    syncLivePlanetSessions([me, titan], 'connected')
    const added = replayDuplicatePlanet()
    expect(added).toMatchObject({ planetName: 'Europa', simulated: true, self: false })
    expect(getSolarState().simulatedSessions).toHaveLength(1)
    expect(getSolarState().notifications.at(-1)).toMatchObject({
      kind: 'join',
      planetName: 'Europa',
      duplicate: true,
      simulated: true,
    })
    const copy = getSolarVisitors().find((v) => v.sessionId === added!.sessionId)
    expect(copy).toMatchObject({ duplicate: true, simulated: true })
  })

  it('donne un identifiant distinct à chaque copie', () => {
    syncLivePlanetSessions([me], 'searching')
    const first = replayDuplicatePlanet()
    const second = replayDuplicatePlanet()
    expect(first!.sessionId).not.toBe(second!.sessionId)
    expect(getSolarVisitors()).toHaveLength(3)
  })

  it('ne fait rien sans planète à copier', () => {
    expect(replayDuplicatePlanet()).toBeNull()
    expect(getSolarState().notifications).toEqual([])
  })

  it('retire la dernière planète simulée et annonce son départ', () => {
    syncLivePlanetSessions([me], 'searching')
    const added = replayDuplicatePlanet()
    setResolvedDuplicateIds([added!.sessionId])
    expect(removeLastSimulatedPlanet()).toEqual(added)
    expect(getSolarState().simulatedSessions).toEqual([])
    expect(getSolarState().resolvedDuplicateIds.size).toBe(0)
    expect(getSolarState().notifications.at(-1)).toMatchObject({
      kind: 'leave',
      planetName: 'Europa',
      duplicate: true,
      simulated: true,
    })
    expect(getSolarVisitors()).toHaveLength(1)
    expect(removeLastSimulatedPlanet()).toBeNull()
  })
})

describe('doublons corrigés', () => {
  it('marque et efface les doublons corrigés', () => {
    syncLivePlanetSessions([me, titan, europaTwin], 'connected')
    setResolvedDuplicateIds(['s-twin'])
    expect(getSolarVisitors().find((v) => v.sessionId === 's-twin')?.resolved).toBe(true)
    expect(getSolarVisitors().find((v) => v.sessionId === 's-me')?.resolved).toBe(false)
    clearResolvedDuplicates()
    expect(getSolarVisitors().every((v) => !v.resolved)).toBe(true)
  })

  it('oublie la correction d’une planète partie', () => {
    syncLivePlanetSessions([me, europaTwin], 'connected')
    setResolvedDuplicateIds(['s-twin'])
    syncLivePlanetSessions([me], 'searching')
    expect(getSolarState().resolvedDuplicateIds.has('s-twin')).toBe(false)
  })
})

describe('notifications', () => {
  it('en garde au plus quatre, les plus récentes', () => {
    syncLivePlanetSessions(
      Array.from({ length: 6 }, (_, i) => session(`s${i}`, `Planète ${i}`, i)),
      'connected',
    )
    const names = getSolarState().notifications.map((n) => n.planetName)
    expect(names).toHaveLength(MAX_SOLAR_NOTIFICATIONS)
    expect(names).toEqual(['Planète 2', 'Planète 3', 'Planète 4', 'Planète 5'])
  })

  it('disparaissent seules après 3 s', () => {
    expect(SOLAR_NOTIFICATION_MS).toBe(3000)
    syncLivePlanetSessions([me], 'searching')
    vi.advanceTimersByTime(SOLAR_NOTIFICATION_MS - 1)
    expect(getSolarState().notifications).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(getSolarState().notifications).toHaveLength(0)
  })

  it('se ferment à la demande et nettoient leur minuteur', () => {
    syncLivePlanetSessions([me], 'searching')
    dismissSolarNotification(getSolarState().notifications[0]!.id)
    expect(getSolarState().notifications).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('reset annule tous les minuteurs', () => {
    syncLivePlanetSessions([me, titan], 'connected')
    expect(vi.getTimerCount()).toBe(2)
    resetSolarPresence()
    expect(vi.getTimerCount()).toBe(0)
    expect(getSolarVisitors()).toEqual([])
  })
})

describe('panneau Data Detective', () => {
  it('s’ouvre et se ferme', () => {
    openPlanetDetective()
    expect(getSolarState().detectiveOpen).toBe(true)
    closePlanetDetective()
    expect(getSolarState().detectiveOpen).toBe(false)
  })
})

describe('hooks React', () => {
  it('suivent le store', () => {
    const { result } = renderHook(() => ({ state: useSolarState(), visitors: useSolarVisitors() }))
    expect(result.current.visitors).toEqual([])
    act(() => syncLivePlanetSessions([me, titan], 'connected'))
    expect(result.current.visitors.map((v) => v.planetName)).toEqual(['Europa', 'Titan'])
    expect(result.current.state.p2pState).toBe('connected')
    act(() => openPlanetDetective())
    expect(result.current.state.detectiveOpen).toBe(true)
  })
})
