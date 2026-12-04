import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setGuardMood } from '../shared/guardMood'
import type { Exhibit } from '../shared/types'
import HallScene from './HallScene'
import { ALL_TARGETS, targetKey } from './targets'
import type { HallTarget } from './targets'

vi.mock('./scene/Architecture', () => ({
  default: ({ pedestals }: { pedestals: string[] }) => <div data-testid="architecture" data-pedestals={pedestals.join()} />,
}))
vi.mock('./scene/WingPiece', () => ({ WingPiece: ({ room }: { room: string }) => <div data-testid="wing" data-room={room} /> }))
vi.mock('./scene/SolarSystem', () => ({ default: () => null }))
vi.mock('./scene/VisitPlus', () => ({
  VISIT_KEY: 'visit:tour',
  default: ({ hot, onVisit }: { hot: boolean; onVisit?: () => void }) => (
    <div data-testid="visit-plus" data-hot={String(hot)} onClick={() => onVisit?.()} />
  ),
}))
vi.mock('./scene/Lighting', () => ({ default: () => null }))
vi.mock('./scene/DefiProps', () => ({ default: ({ id }: { id: string }) => <div data-testid="defi" data-id={id} /> }))
vi.mock('./scene/Sentinel', () => ({
  default: ({ mood, hot }: { mood: string; hot: boolean }) => <div data-testid="sentinel" data-mood={mood} data-hot={String(hot)} />,
}))
vi.mock('./scene/Highlight', () => ({
  default: ({ exhibit, room, seen }: { exhibit: Exhibit; room: string; seen: boolean }) => (
    <div data-testid="highlight" data-room={room} data-exhibit={exhibit.id} data-seen={String(seen)} />
  ),
}))
vi.mock('./scene/kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./scene/kit')>()),
  TargetGroup: ({ target, hot, children }: { target: HallTarget; hot: boolean; children: React.ReactNode }) => (
    <div data-target={targetKey(target)} data-hot={String(hot)}>
      {children}
    </div>
  ),
}))

const exhibit = (id: string, room: Exhibit['room']): Exhibit => ({
  id,
  room,
  title: `Titre ${id}`,
  year: 2021,
  kind: 'real',
  summary: '',
  body: '',
  sources: [],
  addedBy: 'team',
})

const sceneTargets = ALL_TARGETS.filter((t) => t.kind !== 'highlight')

function renderScene(props: Partial<Parameters<typeof HallScene>[0]> = {}) {
  return render(
    <HallScene
      targets={sceneTargets}
      highlights={{}}
      seen={new Set()}
      active={null}
      focused={null}
      reduced={false}
      quality="high"
      onHover={() => {}}
      onSelect={() => {}}
      {...props}
    />,
  )
}

beforeEach(() => {
  // Scene intrinsics (<color>, <fog>, lights) are unknown to react-dom.
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  setGuardMood('idle')
  vi.restoreAllMocks()
})

describe('HallScene', () => {
  it('renders one highlight per entry and none for rooms without one', () => {
    renderScene({
      highlights: { sante: exhibit('vaccin', 'sante'), climat: exhibit('giec', 'climat') },
      seen: new Set(['giec']),
    })
    const highlights = screen.getAllByTestId('highlight')
    expect(highlights.map((h) => h.dataset.room)).toEqual(['sante', 'climat'])
    expect(highlights.map((h) => h.dataset.seen)).toEqual(['false', 'true'])
    expect(screen.getByTestId('architecture').dataset.pedestals).toBe('sante,climat')
    expect(document.querySelector('[data-target="highlight:sante"]')).not.toBeNull()
    expect(document.querySelector('[data-target="highlight:espace"]')).toBeNull()
  })

  it('draws every wing and défi target, the guard as the sentinel', () => {
    renderScene()
    expect(screen.getAllByTestId('wing')).toHaveLength(5)
    expect(screen.getAllByTestId('defi').map((d) => d.dataset.id).sort()).toEqual(['docagent', 'halloffame', 'terminal', 'visitors'])
    expect(screen.getAllByTestId('sentinel')).toHaveLength(1)
  })

  it('passes the current guard mood to the sentinel', () => {
    setGuardMood('speaking')
    renderScene()
    expect(screen.getByTestId('sentinel').dataset.mood).toBe('speaking')
    act(() => setGuardMood('verdict:IA'))
    expect(screen.getByTestId('sentinel').dataset.mood).toBe('verdict:IA')
  })

  it('lights the active and the focused targets', () => {
    renderScene({ active: 'wing:espace', focused: { kind: 'defi', id: 'guard' } })
    expect(document.querySelector('[data-target="wing:espace"]')?.getAttribute('data-hot')).toBe('true')
    expect(document.querySelector('[data-target="wing:sante"]')?.getAttribute('data-hot')).toBe('false')
    expect(screen.getByTestId('sentinel').dataset.hot).toBe('true')
  })

  it('renders VisitPlus, lights it on active hover, and fires onVisit on click', () => {
    const onVisit = vi.fn()
    renderScene({ active: 'visit:tour', onVisit })
    const plus = screen.getByTestId('visit-plus')
    expect(plus.dataset.hot).toBe('true')
    plus.click()
    expect(onVisit).toHaveBeenCalledOnce()
  })
})
