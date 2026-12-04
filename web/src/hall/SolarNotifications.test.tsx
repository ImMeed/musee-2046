import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlanetSession } from '../p2p/planets'
import {
  getSolarState,
  removeLastSimulatedPlanet,
  replayDuplicatePlanet,
  resetSolarPresence,
  SOLAR_NOTIFICATION_MS,
  syncLivePlanetSessions,
} from '../shared/solarPresence'
import SolarNotifications from './SolarNotifications'

const me: PlanetSession = { sessionId: 's-me', planetName: 'Europa', joinedAt: 1, self: true }
const titan: PlanetSession = { sessionId: 's-titan', planetName: 'Titan', joinedAt: 2, self: false }

beforeEach(() => {
  vi.useFakeTimers()
  resetSolarPresence()
})

afterEach(() => {
  act(() => resetSolarPresence())
  vi.useRealTimers()
})

describe('SolarNotifications', () => {
  it('ne rend rien sans notification', () => {
    const { container } = render(<SolarNotifications />)
    expect(container.innerHTML).toBe('')
  })

  it('annonce sa propre planète avec la mention (vous)', () => {
    render(<SolarNotifications />)
    act(() => syncLivePlanetSessions([me], 'searching'))
    const toast = screen.getByRole('status')
    expect(toast.getAttribute('aria-live')).toBe('polite')
    expect(toast.textContent).toContain('Europa a rejoint le système solaire')
    expect(toast.textContent).toContain('(vous)')
    expect(toast.className).toContain('glass')
    expect(toast.querySelector('.font-future')?.textContent).toBe('Europa')
  })

  it('annonce un départ', () => {
    render(<SolarNotifications />)
    act(() => syncLivePlanetSessions([me, titan], 'connected'))
    act(() => syncLivePlanetSessions([me], 'searching'))
    const texts = screen.getAllByRole('status').map((toast) => toast.textContent)
    expect(texts.some((text) => text?.includes('Titan a quitté le système solaire'))).toBe(true)
  })

  it('signale un doublon simulé puis son départ', () => {
    render(<SolarNotifications />)
    act(() => syncLivePlanetSessions([me], 'searching'))
    act(() => {
      replayDuplicatePlanet()
    })
    const joined = screen.getAllByRole('status').at(-1)!
    expect(joined.textContent).toContain('Europa a rejoint le système solaire')
    expect(joined.textContent).toContain('Doublon')
    expect(joined.textContent).toContain('simulation')
    act(() => {
      removeLastSimulatedPlanet()
    })
    expect(screen.getAllByRole('status').at(-1)!.textContent).toContain('Europa a quitté le système solaire')
  })

  it('se ferme au clic et disparaît seule', () => {
    render(<SolarNotifications />)
    act(() => syncLivePlanetSessions([me, titan], 'connected'))
    expect(screen.getAllByRole('status')).toHaveLength(2)
    fireEvent.click(screen.getAllByRole('button', { name: 'Fermer la notification' })[0]!)
    expect(screen.getAllByRole('status')).toHaveLength(1)
    act(() => vi.advanceTimersByTime(SOLAR_NOTIFICATION_MS))
    expect(screen.queryByRole('status')).toBeNull()
    expect(getSolarState().notifications).toEqual([])
  })
})
