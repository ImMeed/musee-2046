import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { Wall, WallView } from '../../p2p'
import { getSolarState, resetSolarPresence, syncLivePlanetSessions } from '../../shared/solarPresence'
import Panel from './Panel'

const mocks = vi.hoisted(() => {
  class WallError extends Error {}
  return {
    supported: { value: true },
    WallError,
    loadOrCreateIdentity: vi.fn(),
    openWall: vi.fn(),
  }
})

vi.mock('../../p2p/support', () => ({ isP2PSupported: () => mocks.supported.value }))
vi.mock('../../p2p', () => ({
  WallError: mocks.WallError,
  loadOrCreateIdentity: mocks.loadOrCreateIdentity,
  openWall: mocks.openWall,
}))

const ME = 'ed25519:moi-0123456789abcdefghij'
const OTHER = 'ed25519:autre-0123456789abcdefghij'
const identity = { algorithm: 'ed25519', publicKey: ME, privateKey: {} as CryptoKey }

function makeView(roomId: string, over: Partial<WallView> = {}): WallView {
  return {
    roomId,
    memories: [
      { id: 'm1', text: 'Mon souvenir', authorKey: ME, createdAt: 1, lastTouched: 1, freshness: 1, faded: false },
      { id: 'm2', text: 'Souvenir pâli', authorKey: OTHER, createdAt: 2, lastTouched: 2, freshness: 0.1, faded: true },
    ],
    chat: [
      { id: 'c1', text: 'Bonjour !', authorKey: OTHER, createdAt: 3 },
      { id: 'c2', text: 'Salut', authorKey: ME, createdAt: 4 },
    ],
    rejectedRecords: 0,
    connection: {
      roomId,
      state: 'connected',
      peerIds: ['p1'],
      persistence: 'indexeddb',
      persistenceSynced: true,
      rejectedUpdates: 0,
      docBytes: 10,
      error: null,
    },
    ...over,
  }
}

interface FakeWall extends Wall {
  emit(view: WallView): void
  addMemory: ReturnType<typeof vi.fn<(text: string) => Promise<void>>>
  restoreMemory: ReturnType<typeof vi.fn<(id: string) => Promise<void>>>
  sendChat: ReturnType<typeof vi.fn<(text: string) => Promise<void>>>
  close: ReturnType<typeof vi.fn<() => Promise<void>>>
}

function fakeWall(roomId: string): FakeWall {
  const listeners = new Set<(view: WallView) => void>()
  let view = makeView(roomId)
  return {
    roomId,
    ready: Promise.resolve(true),
    getView: () => view,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    emit(next) {
      view = next
      for (const listener of listeners) listener(next)
    },
    addMemory: vi.fn(async () => {}),
    restoreMemory: vi.fn(async () => {}),
    sendChat: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  }
}

let walls: FakeWall[] = []

beforeEach(() => {
  resetSolarPresence()
  sessionStorage.clear()
  mocks.supported.value = true
  walls = []
  mocks.loadOrCreateIdentity.mockReset().mockResolvedValue(identity)
  mocks.openWall.mockReset().mockImplementation(async (roomId: string) => {
    const wall = fakeWall(roomId)
    walls.push(wall)
    return wall
  })
})

afterEach(() => {
  act(() => resetSolarPresence())
  vi.restoreAllMocks()
})

async function renderReady(onClose = vi.fn()) {
  const view = render(<Panel onClose={onClose} />)
  await screen.findByText('Mon souvenir')
  return { ...view, onClose }
}

describe('Mur des visiteurs · navigateur compatible', () => {
  it('ouvre la salle d’accueil avec l’identité de l’appareil', async () => {
    await renderReady()
    expect(mocks.loadOrCreateIdentity).toHaveBeenCalledTimes(1)
    expect(mocks.openWall).toHaveBeenCalledWith('accueil', { identity })
    const status = screen.getByRole('list', { name: 'État du mur' }).textContent
    expect(status).toContain('Connecté en pair-à-pair')
    expect(status).toContain('1 pair dans cette salle')
    expect(status).toContain('IndexedDB')
  })

  it('affiche la planète du visiteur depuis la présence P2P', async () => {
    syncLivePlanetSessions([{ sessionId: 's', planetName: 'Titan', joinedAt: 1, self: true }], 'searching')
    await renderReady()
    expect(screen.getByText('Titan')).toBeTruthy()
    expect(screen.getByText(/Présence pair-à-pair : searching · 1 planète en orbite/)).toBeTruthy()
  })

  it('distingue ses propres fiches signées et ravive un souvenir pâli', async () => {
    await renderReady()
    expect(screen.getByText('Mon souvenir').parentElement?.textContent).toContain('Signé (vous)')
    expect(screen.getByText('Souvenir pâli').parentElement?.textContent).toContain('Signé ed25519:autre-01…')
    fireEvent.click(screen.getByRole('button', { name: 'Raviver' }))
    await waitFor(() => expect(walls[0]!.restoreMemory).toHaveBeenCalledWith('m2'))
  })

  it('publie un souvenir et un message signés', async () => {
    await renderReady()
    fireEvent.change(screen.getByLabelText('Votre souvenir'), { target: { value: '  Une belle salle  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Laisser un souvenir' }))
    await waitFor(() => expect(walls[0]!.addMemory).toHaveBeenCalledWith('Une belle salle'))
    await waitFor(() => expect((screen.getByLabelText('Votre souvenir') as HTMLTextAreaElement).value).toBe(''))

    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Coucou' } })
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
    await waitFor(() => expect(walls[0]!.sendChat).toHaveBeenCalledWith('Coucou'))
    expect(screen.getByText('Bonjour !')).toBeTruthy()
  })

  it('affiche le message d’une WallError et garde le brouillon', async () => {
    await renderReady()
    walls[0]!.sendChat.mockRejectedValueOnce(new mocks.WallError('Trop de messages, patientez une minute.'))
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Encore' } })
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Trop de messages, patientez une minute.')
    expect((screen.getByLabelText('Message') as HTMLInputElement).value).toBe('Encore')
  })

  it('suit les mises à jour du mur', async () => {
    await renderReady()
    act(() => walls[0]!.emit(makeView('accueil', { memories: [], rejectedRecords: 2 })))
    expect(screen.getByText('Aucun souvenir dans cette salle.')).toBeTruthy()
    expect(screen.getByText(/2 fiche\(s\) rejetée\(s\)/)).toBeTruthy()
  })

  it('change de salle en fermant la précédente', async () => {
    await renderReady()
    fireEvent.change(screen.getByLabelText('Salle du mur'), { target: { value: 'espace' } })
    await waitFor(() => expect(mocks.openWall).toHaveBeenLastCalledWith('espace', { identity }))
    expect(walls[0]!.close).toHaveBeenCalled()
    expect(mocks.loadOrCreateIdentity).toHaveBeenCalledTimes(1)
  })

  it('ferme le mur au démontage', async () => {
    const { unmount } = await renderReady()
    unmount()
    expect(walls[0]!.close).toHaveBeenCalled()
  })

  it('signale un mur impossible à ouvrir', async () => {
    mocks.openWall.mockRejectedValueOnce(new Error('boom'))
    render(<Panel onClose={vi.fn()} />)
    expect((await screen.findByRole('alert')).textContent).toBe('Le mur n’a pas pu s’ouvrir sur cet appareil.')
  })

  it('ouvre le contrôle planètes et ferme le défi', async () => {
    const { onClose } = await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le contrôle planètes (Data Detective)' }))
    expect(getSolarState().detectiveOpen).toBe(true)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('exporte uniquement ses propres données, sans clé privée', async () => {
    let blob: Blob | undefined
    const createObjectURL = vi.fn((value: Blob) => {
      blob = value
      return 'blob:export'
    })
    const revokeObjectURL = vi.fn()
    const original = { createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL }
    Object.assign(URL, { createObjectURL, revokeObjectURL })
    onTestFinished(() => {
      Object.assign(URL, original)
    })
    let downloaded = ''
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloaded = this.download
    })
    syncLivePlanetSessions([{ sessionId: 's', planetName: 'Io', joinedAt: 1, self: true }], 'searching')
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'Exporter mes données locales (JSON)' }))
    expect(downloaded).toBe('musee-2046-mes-donnees.json')
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:export')
    const data = JSON.parse(await blob!.text())
    expect(data).toMatchObject({
      planetName: 'Io',
      identity: { algorithm: 'ed25519', publicKey: ME, ephemeral: false },
      room: {
        roomId: 'accueil',
        memories: [{ id: 'm1', text: 'Mon souvenir' }],
        chat: [{ id: 'c2', text: 'Salut' }],
      },
      planetDecision: null,
      lastPlanetReviewId: null,
    })
    expect(JSON.stringify(data)).not.toContain('privateKey')
  })
})

describe('Mur des visiteurs · navigateur sans P2P', () => {
  it('reste utilisable sans ouvrir de salle', async () => {
    mocks.supported.value = false
    render(<Panel onClose={vi.fn()} />)
    expect(screen.getByText(/Ce navigateur ne peut pas rejoindre le pair-à-pair/)).toBeTruthy()
    expect(screen.queryByLabelText('Salle du mur')).toBeNull()
    expect(screen.getByRole('button', { name: 'Exporter mes données locales (JSON)' })).toBeTruthy()
    expect(screen.getByText('Limites honnêtes du pair-à-pair')).toBeTruthy()
    await Promise.resolve()
    expect(mocks.openWall).not.toHaveBeenCalled()
    expect(mocks.loadOrCreateIdentity).not.toHaveBeenCalled()
  })
})
