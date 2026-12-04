import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PLANET_CASE_ID, PLANET_CONFIG } from '../p2p/planetDetective'
import type { PlanetSession } from '../p2p/planets'
import {
  getSolarState,
  getSolarVisitors,
  openPlanetDetective,
  resetSolarPresence,
  setResolvedDuplicateIds,
  syncLivePlanetSessions,
} from '../shared/solarPresence'
import PlanetDetectivePanel from './PlanetDetectivePanel'

const SERVICE = 'https://detective.example'
const proofHash = 'b'.repeat(64)
const reviewId = `rev_${'b'.repeat(32)}`

const me: PlanetSession = { sessionId: 's-me', planetName: 'Europa', joinedAt: 1_000, self: true }
const titan: PlanetSession = { sessionId: 's-titan', planetName: 'Titan', joinedAt: 2_000, self: false }
const twin: PlanetSession = { sessionId: 's-twin', planetName: 'Europa', joinedAt: 3_000, self: false }

const records = [
  { recordId: 'planete-a', planetName: 'Europa', value: 1, gallery: 'solar-system' },
  { recordId: 'planete-b', planetName: 'Titan', value: 1, gallery: 'solar-system' },
  { recordId: 'planete-c', planetName: 'Europa', value: 1, gallery: 'solar-system' },
]

const remoteDecision = {
  decisionId: 'dec_42',
  decision: 'flagged',
  reason: 'Deux Europa dans le ciel',
  actor: 'Visiteur',
  createdAt: '2026-12-04T10:00:00.000Z',
  proofHash,
  reviewId,
}

const review = { reviewId, caseId: PLANET_CASE_ID, ruleType: 'sum_deduplicate', proofHash }
const result = {
  sourceDataPreserved: true,
  anomaly: {
    summary: '1 doublon exact détecté',
    faultyRecords: [{ recordId: 'planete-c', issue: 'duplicate', duplicateOf: 'planete-a', excludedValue: 1, reason: 'Même nom que planete-a.' }],
  },
  comparison: { initialValue: 3, estimatedCorrectedValue: 2, delta: -1, deltaPercent: -33.33 },
  reproducibility: { proofHash },
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

interface Call {
  url: string
  method: string
  body: unknown
}

function serviceFetch({ latestDecision = null as unknown } = {}) {
  const calls: Call[] = []
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    if (method === 'POST' && url === `${SERVICE}/api/v1/reviews`) {
      return json({ deduplicated: false, review, result, latestDecision, decisions: [] }, 201)
    }
    if (method === 'POST' && url === `${SERVICE}/api/v1/reviews/${reviewId}/decisions`) {
      return json({ decision: { ...remoteDecision, decisionId: 'dec_99' } }, 201)
    }
    if (method === 'GET' && url === `${SERVICE}/api/v1/reviews/${reviewId}`) {
      return json({
        review,
        snapshot: { ruleType: 'sum_deduplicate', records, config: PLANET_CONFIG },
        result,
        latestDecision: remoteDecision,
        decisions: [remoteDecision],
      })
    }
    return json({ error: { code: 'REVIEW_NOT_FOUND' } }, 404)
  })
  vi.stubGlobal('fetch', fetchMock)
  return { fetchMock, calls }
}

function renderOpen() {
  const view = render(<PlanetDetectivePanel />)
  act(() => openPlanetDetective())
  return view
}

const proof = () => screen.getByRole('region', { name: 'Preuve' })

beforeEach(() => {
  resetSolarPresence()
})

afterEach(() => {
  act(() => resetSolarPresence())
  vi.unstubAllEnvs()
})

describe('PlanetDetectivePanel · ouverture', () => {
  it('ne rend rien tant que le contrôle est fermé', () => {
    const { container } = render(<PlanetDetectivePanel />)
    expect(container.innerHTML).toBe('')
  })

  it('explique la règle et liste la source sans appeler le réseau', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    syncLivePlanetSessions([me, titan, twin], 'connected')
    renderOpen()
    const dialog = screen.getByRole('dialog', { name: 'Contrôle des planètes' })
    expect(dialog.textContent).toContain(
      'Une planète par nom unique : si deux sessions portent le même nom, la plus ancienne est conservée et le doublon est signalé.',
    )
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(/^planete-aEuropa\(vous\)/),
      expect.stringMatching(/^planete-bTitan\d/),
      expect.stringMatching(/^planete-cEuropa\(doublon\)/),
    ])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('se ferme avec Échap ou Fermer', () => {
    renderOpen()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(getSolarState().detectiveOpen).toBe(false)
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() => openPlanetDetective())
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('PlanetDetectivePanel · vérification locale', () => {
  it('isole le doublon et calcule le compteur corrigé', async () => {
    syncLivePlanetSessions([me, titan, twin], 'connected')
    renderOpen()
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier les planètes' }))
    await screen.findByRole('region', { name: 'Preuve' })
    const text = proof().textContent ?? ''
    expect(text).toContain('Données sources préservées')
    expect(text).toContain('Calcul local')
    expect(text).toContain('planete-c → doublon de planete-a')
    expect(text).toContain('Compteur : 3 planètes → 2 planètes')
    expect(text).toMatch(/Écart : [-−]1 planète \([-−]33,33\s%\)/)
    expect(screen.getByTestId('proof-hash').textContent).toMatch(/^[0-9a-f]{64}$/)
  })

  it('ne signale rien quand chaque nom est unique', async () => {
    syncLivePlanetSessions([me, titan], 'connected')
    renderOpen()
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier les planètes' }))
    expect((await screen.findByRole('region', { name: 'Preuve' })).textContent).toContain('Aucun doublon')
    expect(screen.queryByRole('region', { name: 'Décision' })).toBeNull()
  })
})

describe('PlanetDetectivePanel · rejeu', () => {
  it('rejoue un doublon, le vérifie, puis simule son départ', async () => {
    syncLivePlanetSessions([me], 'searching')
    renderOpen()
    expect(screen.queryByRole('button', { name: 'Simuler un départ' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Rejouer un doublon de planète' }))
    expect(getSolarVisitors()).toHaveLength(2)
    await screen.findByRole('region', { name: 'Preuve' })
    expect(proof().textContent).toContain('planete-b → doublon de planete-a')
    expect(proof().textContent).toContain('Compteur : 2 planètes → 1 planète')
    fireEvent.click(screen.getByRole('button', { name: 'Simuler un départ' }))
    expect(getSolarVisitors()).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Simuler un départ' })).toBeNull()
    expect(proof().textContent).toContain('Le ciel a changé')
  })

  it('explique qu’il faut une planète à dupliquer', () => {
    renderOpen()
    fireEvent.click(screen.getByRole('button', { name: 'Rejouer un doublon de planète' }))
    expect(screen.getByRole('alert').textContent).toContain('Aucune planète à dupliquer')
  })
})

describe('PlanetDetectivePanel · décisions', () => {
  async function verified() {
    syncLivePlanetSessions([me, titan, twin], 'connected')
    renderOpen()
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier les planètes' }))
    await screen.findByRole('region', { name: 'Preuve' })
  }

  it('accepte la correction avec la raison par défaut et estompe le doublon', async () => {
    await verified()
    fireEvent.click(screen.getByRole('button', { name: 'Accepter la correction' }))
    expect((await screen.findByText(/Correction acceptée : le doublon s’estompe/)).textContent).toBeTruthy()
    expect([...getSolarState().resolvedDuplicateIds]).toEqual(['s-twin'])
    expect(getSolarVisitors().find((visitor) => visitor.sessionId === 's-twin')?.resolved).toBe(true)
    const stored = JSON.parse(localStorage.getItem('musee-2046-planet-decision') ?? 'null')
    expect(stored).toMatchObject({
      choice: 'accepted',
      reason: 'Correction acceptée : doublon de nom de planète exclu.',
      persisted: 'local',
    })
  })

  it('exige une raison valide pour laisser signalé', async () => {
    await verified()
    fireEvent.click(screen.getByRole('button', { name: 'Laisser signalé' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Le motif doit contenir entre 5 et 1000 caractères.')
    fireEvent.change(screen.getByLabelText('Raison'), { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Accepter la correction' }))
    expect((await screen.findByRole('alert')).textContent).toContain('entre 5 et 1000')
    fireEvent.change(screen.getByLabelText('Raison'), { target: { value: 'x'.repeat(1001) } })
    fireEvent.click(screen.getByRole('button', { name: 'Laisser signalé' }))
    expect((await screen.findByRole('alert')).textContent).toContain('entre 5 et 1000')
    expect(localStorage.getItem('musee-2046-planet-decision')).toBeNull()
  })

  it('laisse signalé : le doublon reste en alerte', async () => {
    await verified()
    act(() => setResolvedDuplicateIds(['s-twin']))
    fireEvent.change(screen.getByLabelText('Raison'), { target: { value: 'Deux visiteurs ont choisi Europa.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Laisser signalé' }))
    expect(await screen.findByText(/Anomalie laissée signalée/)).toBeTruthy()
    expect(getSolarState().resolvedDuplicateIds.size).toBe(0)
  })
})

describe('PlanetDetectivePanel · service Data Detective', () => {
  it('n’envoie que les quatre champs autorisés et affiche la preuve du service', async () => {
    vi.stubEnv('VITE_DETECTIVE_URL', SERVICE)
    const { calls } = serviceFetch()
    syncLivePlanetSessions([me, titan, twin], 'connected')
    renderOpen()
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier les planètes' }))
    await screen.findByRole('region', { name: 'Preuve' })
    expect(proof().textContent).toContain('Preuve du Data Detective')
    expect(proof().textContent).toContain('Même nom que planete-a.')
    expect(screen.getByTestId('proof-hash').textContent).toBe(proofHash)
    const post = calls.find((call) => call.method === 'POST')!
    expect(post.url).toBe(`${SERVICE}/api/v1/reviews`)
    expect(post.body).toEqual({ caseId: PLANET_CASE_ID, ruleType: 'sum_deduplicate', records, config: PLANET_CONFIG })
    for (const record of (post.body as { records: object[] }).records) {
      expect(Object.keys(record).sort()).toEqual(['gallery', 'planetName', 'recordId', 'value'])
    }

    fireEvent.click(screen.getByRole('button', { name: 'Accepter la correction' }))
    expect((await screen.findByText(/Enregistrée par le Data Detective \(dec_99\)/)).textContent).toBeTruthy()
    const decisionCall = calls.find((call) => call.url.endsWith('/decisions'))!
    expect(decisionCall.body).toMatchObject({ decision: 'accepted', reason: 'Correction acceptée : doublon de nom de planète exclu.' })
    expect([...getSolarState().resolvedDuplicateIds]).toEqual(['s-twin'])
  })

  it('bascule en calcul local quand le service est injoignable', async () => {
    vi.stubEnv('VITE_DETECTIVE_URL', SERVICE)
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('hors ligne'))))
    syncLivePlanetSessions([me, titan, twin], 'connected')
    renderOpen()
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier les planètes' }))
    await screen.findByRole('region', { name: 'Preuve' })
    expect(proof().textContent).toContain('Calcul local')
    expect(proof().textContent).toContain('Service injoignable : vérification locale.')
    fireEvent.change(screen.getByLabelText('Raison'), { target: { value: 'Je garde l’alerte.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Laisser signalé' }))
    expect(await screen.findByText(/Gardée sur cet appareil/)).toBeTruthy()
  })
})

describe('PlanetDetectivePanel · après F5', () => {
  it('relit la dernière revue enregistrée sur le service', async () => {
    vi.stubEnv('VITE_DETECTIVE_URL', SERVICE)
    const { calls } = serviceFetch()
    syncLivePlanetSessions([me, titan, twin], 'connected')
    const first = renderOpen()
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier les planètes' }))
    await screen.findByRole('region', { name: 'Preuve' })
    first.unmount()
    act(() => resetSolarPresence())
    calls.length = 0

    renderOpen()
    const archive = await screen.findByRole('region', { name: 'Dernière vérification enregistrée' })
    await waitFor(() => expect(archive.textContent).toContain(reviewId))
    expect(archive.textContent).toContain('Compteur : 3 planètes → 2 planètes')
    expect(archive.textContent).toContain('laissé signalé')
    expect(archive.textContent).toContain('Deux Europa dans le ciel')
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([`GET ${SERVICE}/api/v1/reviews/${reviewId}`])
  })

  it('se rabat sur la dernière revue du cas quand le pointeur manque', async () => {
    vi.stubEnv('VITE_DETECTIVE_URL', SERVICE)
    const { calls } = serviceFetch()
    renderOpen()
    const archive = await screen.findByRole('region', { name: 'Dernière vérification enregistrée' })
    await waitFor(() => expect(archive.textContent).toContain('Aucune revue enregistrée sur le service.'))
    expect(calls.map((call) => call.url)).toEqual([`${SERVICE}/api/v1/cases/${PLANET_CASE_ID}/reviews/latest`])
  })

  it('restaure une décision locale sans réseau', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    syncLivePlanetSessions([me, titan, twin], 'connected')
    const first = renderOpen()
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier les planètes' }))
    await screen.findByRole('region', { name: 'Preuve' })
    fireEvent.click(screen.getByRole('button', { name: 'Accepter la correction' }))
    await screen.findByText(/Gardée sur cet appareil/)
    first.unmount()
    act(() => resetSolarPresence())

    renderOpen()
    const archive = screen.getByRole('region', { name: 'Dernière vérification enregistrée' })
    expect(archive.textContent).toContain('gardée sur cet appareil')
    expect(archive.textContent).toContain('correction acceptée')
    expect(archive.textContent).toContain('Compteur : 3 planètes → 2 planètes')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
