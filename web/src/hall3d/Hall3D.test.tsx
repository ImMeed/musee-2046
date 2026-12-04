import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defis } from '../defis/registry'
import { setGuardMood } from '../shared/guardMood'
import type { Exhibit, RoomId } from '../shared/types'
import Hall3D from './Hall3D'
import { GLIDE_MS } from './camera'
import { targetKey } from './targets'
import type { HallTarget, HallWing } from './targets'

const frames = vi.hoisted(() => new Set<(state: unknown, dt: number) => void>())

vi.mock('@react-three/fiber', async (importOriginal) => {
  const { useEffect } = await import('react')
  return {
    ...(await importOriginal<typeof import('@react-three/fiber')>()),
    useThree: (select: (s: unknown) => unknown) => select({ size: { width: 1600, height: 900 } }),
    Canvas: ({ children }: { children: ReactNode }) => <div data-testid="canvas">{children}</div>,
    useFrame: (callback: (state: unknown, dt: number) => void) => {
      useEffect(() => {
        frames.add(callback)
        return () => {
          frames.delete(callback)
        }
      })
    },
  }
})
// The rig sees the focused target through its pose; tag the pose with the target so tests can read it.
vi.mock('./hallPath', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./hallPath')>()),
  focusPose: (t: HallTarget) => ({ position: [0, 0, 0], target: [0, 0, 0], key: targetKey(t) }),
}))
vi.mock('../motion/ScrollRig', () => ({
  default: ({ focus }: { focus: { pose: { key: string } } | null }) => (
    <div data-testid="camera" data-focused={focus ? focus.pose.key : ''} />
  ),
}))
vi.mock('./scene/Architecture', () => ({
  default: ({ quality }: { quality: string }) => <div data-testid="architecture" data-quality={quality} />,
  WALL_RADIUS: 8.5,
  CEILING: 6.4,
}))
vi.mock('./scene/WingPiece', () => ({ WingPiece: () => null }))
vi.mock('./scene/SolarSystem', () => ({ default: () => null }))
vi.mock('./scene/VisitPlus', () => ({
  VISIT_KEY: 'visit:tour',
  default: ({ onVisit }: { onVisit?: () => void }) => <div data-testid="visit-plus" onClick={() => onVisit?.()} />,
}))
vi.mock('./scene/Lighting', () => ({ default: () => null }))
vi.mock('./scene/DefiProps', () => ({ default: () => null }))
vi.mock('./scene/Sentinel', () => ({ default: ({ mood }: { mood: string }) => <div data-testid="sentinel" data-mood={mood} /> }))
vi.mock('./scene/Highlight', () => ({ default: () => null }))
vi.mock('./scene/kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./scene/kit')>()),
  TargetGroup: ({ target, onSelect, children }: { target: HallTarget; onSelect: (t: HallTarget) => void; children: ReactNode }) => (
    <div data-target={targetKey(target)} onClick={() => onSelect(target)}>
      {children}
    </div>
  ),
}))

const WINGS: HallWing[] = [
  { room: 'sante', title: 'Santé' },
  { room: 'espace', title: 'Espace' },
  { room: 'numerique', title: 'Numérique' },
  { room: 'climat', title: 'Climat' },
  { room: 'societe', title: 'Société' },
]

const exhibit = (id: string, room: RoomId): Exhibit => ({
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

const HIGHLIGHTS = { sante: exhibit('vaccin', 'sante'), climat: exhibit('giec', 'climat') }

const BASE = {
  defis,
  wings: WINGS,
  highlights: HIGHLIGHTS,
  seen: new Set<string>(),
  focused: null,
  onOpen: () => {},
  scroll: { current: 0 },
  layout: 'side' as const,
  parallax: false,
}

function renderHall(props: Partial<Parameters<typeof Hall3D>[0]> = {}) {
  const onOpen = vi.fn()
  const view = render(
    <Hall3D {...BASE} onOpen={onOpen} {...props} />,
  )
  return { ...view, onOpen }
}

function reduceMotion() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduce'),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }))
}

const overlay = () => within(screen.getByRole('group', { name: 'Objets du hall' }))
const camera = () => screen.getByTestId('camera').dataset.focused

function runFrames(count: number, ms: number) {
  act(() => {
    for (let i = 0; i < count; i++) for (const frame of [...frames]) frame({}, ms / 1000)
  })
}

beforeEach(() => {
  // Scene intrinsics (<color>, <fog>, lights) are unknown to react-dom.
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  setGuardMood('idle')
})

describe('Hall3D overlay', () => {
  it('hides the canvas from assistive tech', () => {
    renderHall()
    expect(screen.getByTestId('canvas').closest('[aria-hidden="true"]')).not.toBeNull()
    expect(within(screen.getByTestId('canvas')).queryByRole('button')).toBeNull()
  })

  it('reaches every wing, défi object and highlight from the keyboard', () => {
    renderHall()
    for (const wing of WINGS) {
      expect(overlay().getByRole('link', { name: wing.title }).getAttribute('href')).toBe(`/salle/${wing.room}`)
    }
    const buttons = overlay().getAllByRole('button')
    expect(buttons.map((b) => b.dataset.defi)).toEqual(['guard', 'terminal', 'docagent', 'halloffame', 'visitors'])
    expect(overlay().queryByRole('button', { name: 'Les salles' })).toBeNull()
    expect(overlay().getByRole('link', { name: /Titre vaccin/ }).getAttribute('href')).toBe('/expo/vaccin')
    expect(overlay().getByRole('link', { name: /Titre giec/ }).getAttribute('href')).toBe('/expo/giec')
    expect(overlay().getAllByRole('link')).toHaveLength(7)
  })

  it('has no highlight link for a room without exhibits', () => {
    renderHall({ highlights: {} })
    expect(overlay().getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(WINGS.map((w) => `/salle/${w.room}`))
  })
})

describe('Hall3D glides', () => {
  it('opens a wing at once: its panel leaves the scene in view while the camera travels', () => {
    vi.useFakeTimers()
    const { onOpen } = renderHall()
    const link = overlay().getByRole('link', { name: 'Espace' })
    fireEvent.click(link)
    expect(onOpen).toHaveBeenCalledExactlyOnceWith({ kind: 'wing', room: 'espace' }, link)
  })

  it('leaves modified clicks on a wing link to the browser', () => {
    vi.useFakeTimers()
    const { onOpen } = renderHall()
    fireEvent.click(overlay().getByRole('link', { name: 'Espace' }), { ctrlKey: true })
    act(() => vi.advanceTimersByTime(GLIDE_MS))
    expect(onOpen).not.toHaveBeenCalled()
    expect(camera()).toBe('')
  })

  it('opens a highlight at once', () => {
    const { onOpen } = renderHall()
    fireEvent.click(overlay().getByRole('link', { name: /Titre giec/ }))
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(
      { kind: 'highlight', room: 'climat', exhibitId: 'giec' },
      overlay().getByRole('link', { name: /Titre giec/ }),
    )
  })

  it('opens a défi drawer only after the camera glide', () => {
    vi.useFakeTimers()
    const { onOpen } = renderHall()
    const button = overlay().getByRole('button', { name: 'Le terminal' })
    fireEvent.click(button)
    act(() => vi.advanceTimersByTime(GLIDE_MS - 1))
    expect(onOpen).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(onOpen).toHaveBeenCalledExactlyOnceWith({ kind: 'defi', id: 'terminal' }, button)
  })

  it('a click in the scene hands back the overlay control', () => {
    const { onOpen } = renderHall()
    fireEvent.click(document.querySelector('[data-target="wing:societe"]')!)
    expect(onOpen).toHaveBeenCalledExactlyOnceWith({ kind: 'wing', room: 'societe' }, overlay().getByRole('link', { name: 'Société' }))
  })

  it('a second choice during the glide replaces the first', () => {
    vi.useFakeTimers()
    const { onOpen } = renderHall()
    fireEvent.click(overlay().getByRole('button', { name: 'Le terminal' }))
    act(() => vi.advanceTimersByTime(GLIDE_MS / 2))
    fireEvent.click(overlay().getByRole('link', { name: 'Climat' }))
    act(() => vi.advanceTimersByTime(GLIDE_MS))
    expect(onOpen).toHaveBeenCalledExactlyOnceWith({ kind: 'wing', room: 'climat' }, overlay().getByRole('link', { name: 'Climat' }))
    expect(camera()).toBe('')
  })

  it('cuts straight through with reduced motion', () => {
    reduceMotion()
    const { onOpen } = renderHall()
    fireEvent.click(overlay().getByRole('link', { name: 'Santé' }))
    expect(onOpen).toHaveBeenLastCalledWith({ kind: 'wing', room: 'sante' }, overlay().getByRole('link', { name: 'Santé' }))
    const guard = overlay().getByRole('button', { name: 'Le gardien' })
    fireEvent.click(guard)
    expect(onOpen).toHaveBeenLastCalledWith({ kind: 'defi', id: 'guard' }, guard)
    expect(onOpen).toHaveBeenCalledTimes(2)
  })

  it('does not open anything if unmounted mid-glide', () => {
    vi.useFakeTimers()
    const { onOpen, unmount } = renderHall()
    fireEvent.click(overlay().getByRole('button', { name: 'Le terminal' }))
    unmount()
    vi.advanceTimersByTime(GLIDE_MS * 2)
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('frames the focused target: the sentinel face for the guard', () => {
    const { rerender } = renderHall({ focused: { kind: 'defi', id: 'guard' } })
    expect(camera()).toBe('defi:guard')
    rerender(<Hall3D {...BASE} />)
    expect(camera()).toBe('')
  })
})

describe('Hall3D scene wiring', () => {
  it('shows the guard mood on the sentinel', () => {
    renderHall()
    expect(screen.getByTestId('sentinel').dataset.mood).toBe('idle')
    act(() => setGuardMood('verdict:humain'))
    expect(screen.getByTestId('sentinel').dataset.mood).toBe('verdict:humain')
  })

  it('starts in high quality and drops to low after two slow seconds', () => {
    renderHall()
    const quality = () => screen.getByTestId('architecture').dataset.quality
    expect(quality()).toBe('high')
    runFrames(59, 33)
    expect(quality()).toBe('high')
    runFrames(2, 33)
    expect(quality()).toBe('low')
    runFrames(200, 10)
    expect(quality()).toBe('low')
  })

  it('keeps high quality on a smooth device', () => {
    renderHall()
    runFrames(130, 16.7)
    expect(screen.getByTestId('architecture').dataset.quality).toBe('high')
    expect(frames.size).toBe(0)
  })

  it('forwards clicking the 3D VisitPlus prop to onVisit', () => {
    const onVisit = vi.fn()
    renderHall({ onVisit })
    fireEvent.click(screen.getByTestId('visit-plus'))
    expect(onVisit).toHaveBeenCalledOnce()
  })
})
