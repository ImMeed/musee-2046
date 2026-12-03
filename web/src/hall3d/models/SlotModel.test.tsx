import { render, screen, waitFor } from '@testing-library/react'
import { Group } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetManifestCache } from './manifest'
import SlotModel from './SlotModel'

const useGLTF = vi.hoisted(() => vi.fn())

vi.mock('@react-three/drei', () => ({ useGLTF }))
vi.mock('@react-three/fiber', () => ({ useFrame: () => {}, useThree: () => ({ invalidate: () => {} }) }))

const entry = {
  slot: 'sentinel',
  file: 'sentinel.glb',
  source: 'https://example.org/robot',
  licence: 'CC0-1.0',
  author: 'Quaternius',
  scale: 2,
  position: [1, 0, 0],
}

function stubManifest(body: unknown[]) {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => body })))
}

const stand = <div data-testid="stand-in" />

beforeEach(() => {
  resetManifestCache()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  useGLTF.mockReset()
})

describe('SlotModel', () => {
  it('renders the stand-in when the slot has no manifest entry', async () => {
    stubManifest([])
    render(<SlotModel slot="prop:bench" fallback={stand} />)
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(screen.getByTestId('stand-in')).toBeTruthy()
    expect(useGLTF).not.toHaveBeenCalled()
  })

  it('renders the stand-in when the GLB fails to load, without throwing', async () => {
    stubManifest([entry])
    useGLTF.mockImplementation(() => {
      throw new Error('404 sentinel.glb')
    })
    render(<SlotModel slot="sentinel" fallback={stand} />)
    await waitFor(() => expect(useGLTF).toHaveBeenCalled())
    expect(screen.getByTestId('stand-in')).toBeTruthy()
  })

  it('keeps other slots unaffected when one fails', async () => {
    stubManifest([entry, { ...entry, slot: 'prop:bench', file: 'bench.glb' }])
    useGLTF.mockImplementation((url: string) => {
      if (url.endsWith('sentinel.glb')) throw new Error('corrupt')
      return { scene: new Group(), animations: [] }
    })
    const { container } = render(
      <>
        <SlotModel slot="sentinel" fallback={<i data-testid="sentinel-stand" />} />
        <SlotModel slot="prop:bench" fallback={<i data-testid="bench-stand" />} />
      </>,
    )
    await waitFor(() => expect(container.querySelector('primitive')).not.toBeNull())
    expect(screen.getByTestId('sentinel-stand')).toBeTruthy()
    expect(screen.queryByTestId('bench-stand')).toBeNull()
  })

  it('renders the loaded model as a primitive, resolved under /models/', async () => {
    stubManifest([entry])
    useGLTF.mockReturnValue({ scene: new Group(), animations: [] })
    const { container } = render(<SlotModel slot="sentinel" fallback={stand} />)
    await waitFor(() => expect(container.querySelector('primitive')).not.toBeNull())
    expect(screen.queryByTestId('stand-in')).toBeNull()
    expect(useGLTF).toHaveBeenCalledWith('/models/sentinel.glb')
  })

  it('reports the loaded scene to onLoad', async () => {
    stubManifest([entry])
    useGLTF.mockReturnValue({ scene: new Group(), animations: [] })
    const onLoad = vi.fn()
    render(<SlotModel slot="sentinel" fallback={stand} onLoad={onLoad} />)
    await waitFor(() => expect(onLoad).toHaveBeenCalled())
    const [loaded, clips, e] = onLoad.mock.calls[0]
    expect(loaded).toBeInstanceOf(Group)
    expect(clips).toEqual([])
    expect(e.slot).toBe('sentinel')
  })
})
