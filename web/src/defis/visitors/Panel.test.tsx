import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest'
import type { Identity, RoomConnectionState, Wall, WallChat, WallMemory, WallView } from '../../p2p'
import { checkSouls, type SoulRecord } from '../../p2p/souls'
import type { Peer, Room } from '../../shared/types'

const museum = vi.hoisted(() => ({ rooms: [] as Room[], peers: [] as Peer[] }))
const p2p = vi.hoisted(() => ({ supported: vi.fn(), loadOrCreateIdentity: vi.fn(), openWall: vi.fn() }))

// The real P2P module is kept (souls, Data Detective client); only the network edges are replaced.
vi.mock('trystero', async () => {
  const loopback = await import('../../p2p/test/loopback')
  return { joinRoom: loopback.joinRoom }
})
vi.mock('y-indexeddb', () => ({
  IndexeddbPersistence: class {
    whenSynced = Promise.resolve(true)
    destroy = async () => undefined
  },
}))
vi.mock('../../shared/museum', () => ({ useMuseum: () => museum }))
vi.mock('../../p2p', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../p2p')>()),
  isP2PSupported: p2p.supported,
  loadOrCreateIdentity: p2p.loadOrCreateIdentity,
  openWall: p2p.openWall,
}))

import Panel from './Panel'

/* -------------------------------- Fixtures ------------------------------- */

const BASE = 'http://localhost:4000'
const T0 = Date.UTC(2026, 11, 4, 20, 0, 0)
const SAME_BROWSER = 'c'.repeat(64)
const OTHER_BROWSER = 'd'.repeat(64)
const IDENTITY: Identity = { algorithm: 'ed25519', publicKey: `ed25519:${'k'.repeat(43)}`, privateKey: {} as CryptoKey }

const room = (id: Room['id'], title: string, order: number): Room => ({ id, title, theme: title, order })

/** Two tabs of one browser (same key, so same hash) and a second browser. */
const hallPeers = (): Peer[] => [
  { peerId: 'trystero-self', self: true, joinedAt: T0, participantHash: SAME_BROWSER },
  { peerId: 'trystero-tab2', self: false, joinedAt: T0 + 1000, participantHash: SAME_BROWSER },
  { peerId: 'trystero-other', self: false, joinedAt: T0 + 2000, participantHash: OTHER_BROWSER },
]

interface FakeWall extends Wall {
  addMemory: ReturnType<typeof vi.fn<(text: string) => Promise<void>>>
  sendChat: ReturnType<typeof vi.fn<(text: string) => Promise<void>>>
  restoreMemory: ReturnType<typeof vi.fn<(id: string) => Promise<void>>>
  close: ReturnType<typeof vi.fn<() => Promise<void>>>
}

const walls: FakeWall[] = []

function fakeWall(roomId: string, state: RoomConnectionState = 'connected'): FakeWall {
  const listeners = new Set<(view: WallView) => void>()
  let view: WallView = {
    roomId,
    memories: [],
    chat: [],
    rejectedRecords: 0,
    connection: { roomId, state, peerIds: [], persistence: 'indexeddb', persistenceSynced: true, rejectedUpdates: 0, docBytes: 0, error: null },
  }
  const publish = (next: Partial<WallView>) => {
    view = { ...view, ...next }
    listeners.forEach((listener) => listener(view))
  }
  let counter = 0
  const wall: FakeWall = {
    roomId,
    ready: Promise.resolve(true),
    getView: () => view,
    subscribe: (listener) => {
      listeners.add(listener)
      listener(view)
      return () => listeners.delete(listener)
    },
    addMemory: vi.fn(async (text: string) => {
      const memory: WallMemory = { id: `m${++counter}`, text, authorKey: IDENTITY.publicKey, createdAt: T0, lastTouched: T0, freshness: 1, faded: false }
      publish({ memories: [...view.memories, memory] })
    }),
    sendChat: vi.fn(async (text: string) => {
      const chat: WallChat = { id: `c${++counter}`, text, authorKey: IDENTITY.publicKey, createdAt: T0 }
      publish({ chat: [...view.chat, chat] })
    }),
    restoreMemory: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
  }
  walls.push(wall)
  return wall
}

/* ------------------------------ Fake service ----------------------------- */

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

interface StoredReview {
  reviewId: string
  proofHash: string
  records: SoulRecord[]
  decisions: Record<string, unknown>[]
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** In-memory Data Detective speaking the `/api/v1/reviews` contract for `case-soul-counter`. */
function fakeService() {
  const reviews = new Map<string, StoredReview>()
  let latest: StoredReview | null = null
  const payload = (review: StoredReview) => {
    const local = checkSouls(review.records)
    return {
      review: { reviewId: review.reviewId, caseId: 'case-soul-counter', ruleType: 'sum_deduplicate', proofHash: review.proofHash, createdAt: '2026-12-04T20:00:00.000Z' },
      result: {
        sourceDataPreserved: true,
        anomaly: { summary: `${local.faultyRecords.length} doublon(s)`, faultyRecords: local.faultyRecords.map((f) => ({ ...f, reason: `Même âme que ${f.duplicateOf}.` })) },
        comparison: { ...local.comparison, impactExplanation: `Le compteur passe de ${local.comparison.initialValue} à ${local.comparison.estimatedCorrectedValue} âmes.` },
        reproducibility: { proofHash: review.proofHash },
      },
      latestDecision: review.decisions.at(-1) ?? null,
      decisions: review.decisions,
    }
  }
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input))
    const method = init?.method ?? 'GET'
    if (method === 'POST' && url.pathname === '/api/v1/reviews') {
      const body = JSON.parse(String(init?.body)) as { records: SoulRecord[] }
      const proofHash = await sha256(JSON.stringify(body.records))
      const reviewId = `rev_${proofHash.slice(0, 32)}`
      const known = reviews.get(reviewId)
      const review = known ?? { reviewId, proofHash, records: body.records, decisions: [] }
      reviews.set(reviewId, review)
      latest = review
      return json({ deduplicated: known !== undefined, ...payload(review) }, known ? 200 : 201)
    }
    const decisionMatch = /^\/api\/v1\/reviews\/(rev_[0-9a-f]{32})\/decisions$/.exec(url.pathname)
    if (method === 'POST' && decisionMatch) {
      const review = reviews.get(decisionMatch[1])
      if (!review) return json({ error: { code: 'REVIEW_NOT_FOUND' } }, 404)
      const body = JSON.parse(String(init?.body)) as { decision: string; reason: string; actor: string }
      const decision = {
        decisionId: `dec_${review.decisions.length + 1}`,
        decision: body.decision,
        reason: body.reason,
        actor: body.actor,
        createdAt: '2026-12-04T20:05:00.000Z',
        proofHash: review.proofHash,
        reviewId: review.reviewId,
      }
      review.decisions.push(decision)
      return json({ decision }, 201)
    }
    const reviewMatch = /^\/api\/v1\/reviews\/(rev_[0-9a-f]{32})$/.exec(url.pathname)
    const target = reviewMatch ? reviews.get(reviewMatch[1]) : url.pathname === '/api/v1/cases/case-soul-counter/reviews/latest' ? latest : undefined
    if (method === 'GET' && (reviewMatch || url.pathname.endsWith('/reviews/latest'))) {
      if (!target) return json({ error: { code: 'REVIEW_NOT_FOUND' } }, 404)
      return json({ ...payload(target), snapshot: { ruleType: 'sum_deduplicate', records: target.records } })
    }
    return json({ error: { code: 'NOT_FOUND' } }, 404)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const calls = (fetchMock: ReturnType<typeof fakeService>, method: string, path: string | RegExp) =>
  fetchMock.mock.calls.filter(([input, init]) => {
    const pathname = new URL(String(input)).pathname
    return (init?.method ?? 'GET') === method && (typeof path === 'string' ? pathname === path : path.test(pathname))
  })

/* --------------------------------- Setup --------------------------------- */

beforeEach(() => {
  walls.length = 0
  museum.rooms = [room('espace', 'Espace', 2), room('sante', 'Santé', 1)]
  museum.peers = hallPeers()
  p2p.supported.mockReset().mockReturnValue(true)
  p2p.loadOrCreateIdentity.mockReset().mockResolvedValue(IDENTITY)
  p2p.openWall.mockReset().mockImplementation(async (roomId: string) => fakeWall(roomId))
})

afterEach(() => {
  vi.unstubAllEnvs()
})

const souls = () => within(screen.getByRole('region', { name: /Sessions en direct|Instantané figé/ }))
const verify = () => fireEvent.click(screen.getByRole('button', { name: 'Vérifier ce compteur' }))
const replay = () => fireEvent.click(screen.getByRole('button', { name: 'Rejouer un doublon' }))
const reasonField = () => screen.getByLabelText(/^Raison/)
const faulty = () => within(screen.getByRole('list', { name: 'Sessions fautives' })).getAllByRole('listitem').map((li) => li.textContent)

function renderLocal() {
  const fetchMock = vi.fn(async () => json({}, 404))
  vi.stubGlobal('fetch', fetchMock)
  const view = render(<Panel onClose={() => {}} />)
  return { ...view, fetchMock }
}

/* --------------------------------- Tests --------------------------------- */

describe('Le compteur d’âmes (présence P2P)', () => {
  test('shows the live counter, the honest rule, the sessions and the P2P status', async () => {
    const { fetchMock } = renderLocal()
    expect(screen.getByRole('heading', { name: 'Le mur des visiteurs' })).toBeTruthy()
    expect(screen.getByText('3')).toBeTruthy()
    expect(screen.getByText('âmes dans le hall')).toBeTruthy()
    expect(screen.getByText(/Une âme = un navigateur : deux onglets du même navigateur partagent une identité/)).toBeTruthy()
    const rows = souls().getAllByRole('row').slice(1)
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(/^sess-a\(vous\)p1/),
      expect.stringMatching(/^sess-bp1/),
      expect.stringMatching(/^sess-cp2/),
    ])
    expect(await screen.findByText('P2P actif (WebRTC)')).toBeTruthy()
    expect(screen.getByText('IndexedDB local')).toBeTruthy()
    const fingerprintHash = (await sha256(IDENTITY.publicKey)).slice(0, 12).match(/.{4}/g)!.join('·')
    expect(await screen.findByText(fingerprintHash)).toBeTruthy()
    // No raw key or hash on screen, and no service call without VITE_DETECTIVE_URL.
    expect(document.body.textContent).not.toContain(SAME_BROWSER)
    expect(document.body.textContent).not.toContain(IDENTITY.publicKey)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('the counter reads "1 âme" for a lone visitor', () => {
    museum.peers = hallPeers().slice(0, 1)
    renderLocal()
    expect(screen.getByText('âme dans le hall')).toBeTruthy()
  })

  test('local verification finds the second tab and never calls fetch', async () => {
    const { fetchMock } = renderLocal()
    verify()
    expect(await screen.findByText('Calcul local')).toBeTruthy()
    expect(screen.getByText('Données sources préservées')).toBeTruthy()
    expect(faulty()).toEqual(['Session sess-b → répète sess-a'])
    expect(screen.getByText(/Compteur :/).textContent).toMatch(/3 âmes → 2 âmes \(écart −1, −33,33 % par rapport au compteur initial\)/)
    expect(screen.getByText('Empreinte locale de l’instantané :')).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Instantané figé des sessions' })).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('an empty hall verifies to 0 → 0 with a "—" percentage and cannot replay', async () => {
    museum.peers = []
    renderLocal()
    expect((screen.getByRole('button', { name: 'Rejouer un doublon' }) as HTMLButtonElement).disabled).toBe(true)
    verify()
    expect(await screen.findByText('Calcul local')).toBeTruthy()
    expect(screen.getByText(/Compteur :/).textContent).toMatch(/0 âme → 0 âme \(écart 0, — par rapport/)
  })

  test('replaying a duplicate copies my session on this device only', async () => {
    renderLocal()
    replay()
    expect(await screen.findByText('Calcul local')).toBeTruthy()
    expect(screen.getByText(/jamais diffusée aux autres visiteurs/)).toBeTruthy()
    const rows = souls().getAllByRole('row').slice(1).map((row) => row.textContent)
    expect(rows).toHaveLength(4)
    expect(rows[1]).toMatch(/^sess-b\(rejeu\)p1/)
    expect(faulty()).toEqual(['Session sess-b → répète sess-a', 'Session sess-c → répète sess-a'])
    expect(screen.getByText(/Compteur :/).textContent).toMatch(/4 âmes → 2 âmes \(écart −2, −50 %/)
    // The museum's live presence is untouched.
    expect(museum.peers).toHaveLength(3)
  })
})

describe('Le compteur d’âmes (Data Detective)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_DETECTIVE_URL', `${BASE}/`)
  })

  test('posts a frozen, pseudonymous 4-field snapshot to /api/v1/reviews and shows the proof', async () => {
    const fetchMock = fakeService()
    render(<Panel onClose={() => {}} />)
    expect(screen.getByText(/instantané figé de 4 champs par session/)).toBeTruthy()
    verify()
    expect(await screen.findByText('Preuve du Data Detective')).toBeTruthy()
    const [post] = calls(fetchMock, 'POST', '/api/v1/reviews')
    const body = JSON.parse(String(post[1]?.body))
    expect(body).toEqual({
      caseId: 'case-soul-counter',
      ruleType: 'sum_deduplicate',
      records: [
        { recordId: 'sess-a', participantHash: 'p1', value: 1, gallery: 'hall' },
        { recordId: 'sess-b', participantHash: 'p1', value: 1, gallery: 'hall' },
        { recordId: 'sess-c', participantHash: 'p2', value: 1, gallery: 'hall' },
      ],
      config: expect.objectContaining({ uniqueKeyFields: ['participantHash'], unit: 'âmes' }),
    })
    expect(String(post[1]?.body)).not.toMatch(/trystero|c{64}|d{64}|ed25519/)
    const proofHash = await sha256(JSON.stringify(body.records))
    expect(screen.getByText(`${proofHash.slice(0, 12)}…`)).toBeTruthy()
    expect(screen.getByText('Le compteur passe de 3 à 2 âmes.')).toBeTruthy()
    expect(faulty()).toEqual(['Session sess-b → répète sess-a'])
    expect(localStorage.getItem('musee-2046-soul-review')).toBe(`rev_${proofHash.slice(0, 32)}`)
  })

  test('falls back to the local check when the service is unreachable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    render(<Panel onClose={() => {}} />)
    verify()
    expect(await screen.findByText('Calcul local')).toBeTruthy()
    expect(screen.getByText('Service injoignable : vérification locale.')).toBeTruthy()
    expect(faulty()).toEqual(['Session sess-b → répète sess-a'])
  })

  test('a remote decision is stored on the review, then restored after a reload (F5)', async () => {
    const fetchMock = fakeService()
    const first = render(<Panel onClose={() => {}} />)
    verify()
    expect(await screen.findByText('Preuve du Data Detective')).toBeTruthy()

    fireEvent.change(reasonField(), { target: { value: 'Deux onglets du même navigateur.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Laisser signalé' }))
    expect(await screen.findByText('Compteur laissé signalé')).toBeTruthy()
    expect(screen.getByText(/Enregistrée sur le Data Detective par Visiteur/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Accepter la correction' }))
    expect(await screen.findByText('Correction acceptée : chaque âme compte une fois.')).toBeTruthy()

    const posts = calls(fetchMock, 'POST', /\/decisions$/)
    expect(posts.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      { decision: 'flagged', reason: 'Deux onglets du même navigateur.', actor: 'Visiteur' },
      { decision: 'accepted', reason: 'Contrôle accepté.', actor: 'Visiteur' },
    ])
    const keys = posts.map(([, init]) => new Headers(init?.headers).get('Idempotency-Key'))
    expect(keys[0]).toMatch(/^souls-/)
    expect(keys[1]).not.toBe(keys[0])

    first.unmount()
    render(<Panel onClose={() => {}} />)
    const archive = within(await screen.findByRole('region', { name: 'Dernière vérification enregistrée' }))
    expect(await archive.findByText('Correction acceptée : chaque âme compte une fois.')).toBeTruthy()
    expect(archive.getByText('Preuve du Data Detective')).toBeTruthy()
    expect(archive.getByText('Contrôle accepté.')).toBeTruthy()
    expect(archive.getByText(/dec_2/)).toBeTruthy()
    expect(calls(fetchMock, 'GET', /^\/api\/v1\/reviews\/rev_/)).toHaveLength(1)
  })
})

describe('Décisions locales', () => {
  test('leaving it flagged requires a 5+ character reason, accepting does not', async () => {
    renderLocal()
    verify()
    expect(await screen.findByText('Calcul local')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Laisser signalé' }))
    expect(screen.getByRole('alert').textContent).toBe('Indiquez une raison pour laisser le compteur signalé.')
    expect(document.activeElement).toBe(reasonField())

    fireEvent.change(reasonField(), { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Accepter la correction' }))
    expect(screen.getByRole('alert').textContent).toBe('La raison doit contenir au moins 5 caractères.')

    fireEvent.change(reasonField(), { target: { value: 'Onglet en double' } })
    fireEvent.click(screen.getByRole('button', { name: 'Laisser signalé' }))
    expect(await screen.findByText('Compteur laissé signalé')).toBeTruthy()
    expect(screen.getByText('Onglet en double')).toBeTruthy()
    expect(screen.getByText(/Gardée sur cet appareil par Visiteur/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Accepter la correction' }))
    expect(await screen.findByText('Correction acceptée : chaque âme compte une fois.')).toBeTruthy()
    expect(screen.getByText('Contrôle accepté.')).toBeTruthy()
  })

  test('a local decision comes back after a reload, without any fetch', async () => {
    const first = renderLocal()
    verify()
    expect(await screen.findByText('Calcul local')).toBeTruthy()
    fireEvent.change(reasonField(), { target: { value: 'Je garde le signalement.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Laisser signalé' }))
    expect(await screen.findByText('Compteur laissé signalé')).toBeTruthy()

    first.unmount()
    const second = renderLocal()
    const archive = within(screen.getByRole('region', { name: 'Dernière vérification enregistrée' }))
    expect(archive.getByText('Compteur laissé signalé')).toBeTruthy()
    expect(archive.getByText('Je garde le signalement.')).toBeTruthy()
    expect(archive.getByText(/Compteur :/).textContent).toMatch(/3 âmes → 2 âmes/)
    expect(second.fetchMock).not.toHaveBeenCalled()
  })
})

describe('Le mur des souvenirs et le chat', () => {
  test('opens the first room and posts a signed memory with an optional author', async () => {
    renderLocal()
    await waitFor(() => expect(p2p.openWall).toHaveBeenCalledWith('sante', { identity: IDENTITY }))
    expect(await screen.findByText('Aucun souvenir épinglé dans cette salle.')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Épingler le souvenir' }))
    expect(screen.getByRole('alert').textContent).toBe('Écrivez un souvenir avant de l’épingler.')
    expect(walls[0].addMemory).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Auteur (facultatif)'), { target: { value: 'Ada' } })
    fireEvent.change(screen.getByLabelText('Souvenir'), { target: { value: 'Le premier vaccin ARNm' } })
    fireEvent.click(screen.getByRole('button', { name: 'Épingler le souvenir' }))
    expect(walls[0].addMemory).toHaveBeenCalledWith('Ada — Le premier vaccin ARNm')
    const memories = within(await screen.findByRole('list', { name: 'Souvenirs' }))
    expect(memories.getByText('Ada — Le premier vaccin ARNm')).toBeTruthy()
    expect(memories.getByText(/Signé .*\(vous\)/)).toBeTruthy()
    expect((screen.getByLabelText('Souvenir') as HTMLTextAreaElement).value).toBe('')
  })

  test('sends a signed chat message and shows it in the live log', async () => {
    renderLocal()
    expect(await screen.findByText('Personne n’a encore parlé ici.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Bonjour le hall' } })
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(walls[0].sendChat).toHaveBeenCalledWith('Bonjour le hall')
    const log = within(screen.getByRole('log', { name: 'Chat en direct' }))
    expect(await log.findByText('Bonjour le hall')).toBeTruthy()
  })

  test('a wall error (rate limit) is shown as an alert', async () => {
    const { WallError } = await import('../../p2p')
    renderLocal()
    expect(await screen.findByText('Personne n’a encore parlé ici.')).toBeTruthy()
    walls[0].sendChat.mockRejectedValueOnce(new WallError('Trop de messages. Patientez une minute.'))
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Encore' } })
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Trop de messages. Patientez une minute.')
  })

  test('switching room closes the previous wall and opens the new one', async () => {
    renderLocal()
    await waitFor(() => expect(walls).toHaveLength(1))
    fireEvent.change(screen.getByLabelText('Salle'), { target: { value: 'espace' } })
    await waitFor(() => expect(p2p.openWall).toHaveBeenLastCalledWith('espace', { identity: IDENTITY }))
    expect(walls[0].close).toHaveBeenCalled()
    await waitFor(() => expect(walls).toHaveLength(2))
  })

  test('without a secure context nothing P2P is opened', () => {
    p2p.supported.mockReturnValue(false)
    renderLocal()
    expect(screen.getByText('P2P indisponible (HTTPS requis)')).toBeTruthy()
    expect(screen.getByText(/Le mur pair-à-pair demande une connexion sécurisée/)).toBeTruthy()
    expect(screen.getByText('Mémoire')).toBeTruthy()
    expect(p2p.loadOrCreateIdentity).not.toHaveBeenCalled()
    expect(p2p.openWall).not.toHaveBeenCalled()
  })

  test('a room with no peers reads as local mode', async () => {
    p2p.openWall.mockImplementation(async (roomId: string) => fakeWall(roomId, 'no-peers'))
    renderLocal()
    expect(await screen.findByText('Mode local (IndexedDB)')).toBeTruthy()
  })
})

describe('Export JSON', () => {
  test('downloads memories, chat and the last soul decision, without keys', async () => {
    const blobs: Blob[] = []
    const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL }
    URL.createObjectURL = vi.fn((blob: Blob) => {
      blobs.push(blob)
      return 'blob:export'
    })
    URL.revokeObjectURL = vi.fn()
    onTestFinished(() => {
      URL.createObjectURL = original.create
      URL.revokeObjectURL = original.revoke
    })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    renderLocal()
    expect(await screen.findByText('Personne n’a encore parlé ici.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Souvenir'), { target: { value: 'Une aurore boréale' } })
    fireEvent.click(screen.getByRole('button', { name: 'Épingler le souvenir' }))
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Salut' } })
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(await screen.findByText('Salut')).toBeTruthy()
    verify()
    expect(await screen.findByText('Calcul local')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Accepter la correction' }))
    expect(await screen.findByText('Correction acceptée : chaque âme compte une fois.')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Exporter mes données locales (JSON)' }))
    expect(click).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Export prêt : musee-2046-mes-donnees.json')).toBeTruthy()
    const text = await blobs[0].text()
    const data = JSON.parse(text)
    expect(data).toMatchObject({
      format: 'musee-2046-visiteurs-v1',
      roomId: 'sante',
      memories: [{ text: 'Une aurore boréale', mine: true }],
      chat: [{ text: 'Salut', mine: true }],
      soulDecision: { choice: 'accepted', comparison: { initialValue: 3, estimatedCorrectedValue: 2 } },
    })
    expect(data.identityFingerprint).toMatch(/^[0-9a-f]{4}·[0-9a-f]{4}·[0-9a-f]{4}$/)
    expect(text).not.toContain(IDENTITY.publicKey)
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:export'))
    click.mockRestore()
  })
})
