import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { Exhibit, Vote } from '../../shared/types'

const museum = vi.hoisted(() => ({
  exhibits: [] as Exhibit[],
  votes: [] as Vote[],
  castVote: vi.fn(),
}))

const api = vi.hoisted(() => ({
  isDetectiveEnabled: vi.fn(),
  fetchLatestRankingReview: vi.fn(),
  createRankingReview: vi.fn(),
  submitReviewDecision: vi.fn(),
}))

vi.mock('../../shared/museum', () => ({ useMuseum: () => museum }))
vi.mock('./api', () => api)

import Panel from './Panel'

// Real output of the Data Detective engine for v1, v2, v3 + the replayed duplicate v3-doublon-1.
const RESULT = {"sourceDataPreserved": true, "rule": {"ruleType": "rank_dedupe_votes", "label": "Classement par votes avec déduplication (peerId, exhibitId)", "description": "Un même visiteur (peerId) ne compte qu'une fois par pièce (exhibitId) : le vote le plus ancien (at croissant, puis voteId) est conservé, les suivants sont exclus du classement corrigé. Les votes portant sur une pièce inconnue sont ignorés.", "config": {"unit": "votes"}}, "anomaly": {"type": "duplicate", "severity": "high", "summary": "1 vote en double détecté : v3-doublon-1 duplique v3 (visiteur p3, pièce a).", "detectionRule": "Un même visiteur (peerId) ne compte qu'une fois par pièce (exhibitId) : le vote le plus ancien (at croissant, puis voteId) est conservé, les suivants sont exclus du classement corrigé. Les votes portant sur une pièce inconnue sont ignorés.", "faultyRecords": [{"recordId": "v3-doublon-1", "issue": "duplicate", "duplicateOf": "v3", "reason": "Vote répété du visiteur p3 pour « Alpha » : le premier vote (v3) est conservé, celui-ci est exclu du classement corrigé.", "excludedValue": 1, "record": {"voteId": "v3-doublon-1", "exhibitId": "a", "peerId": "p3", "at": 3000}}], "affectedReferenceRecords": [{"recordId": "v3", "role": "canonical", "note": "Vote canonique conservé (premier vote du visiteur p3 pour « Alpha »).", "value": 1, "record": {"voteId": "v3", "exhibitId": "a", "peerId": "p3", "at": 3000}}]}, "ignoredRecords": [], "ranking": {"before": [{"exhibitId": "a", "title": "Alpha", "count": 2, "rank": 1}, {"exhibitId": "b", "title": "Béta", "count": 2, "rank": 1}], "after": [{"exhibitId": "b", "title": "Béta", "count": 2, "rank": 1}, {"exhibitId": "a", "title": "Alpha", "count": 1, "rank": 2}], "changed": true}, "comparison": {"initialValue": 4, "estimatedCorrectedValue": 3, "delta": -1, "deltaPercent": -25, "percentBase": "initial", "unit": "votes", "initialRecordCount": 4, "correctedRecordCount": 3, "impactExplanation": "Le vote répété (v3-doublon-1 → v3) est compté en plus du premier vote du même visiteur : le total estimé corrigé est 3 votes au lieu de 4 votes (écart -1 vote, -25 % par rapport au total initial). Le classement change : en tête avant correction « Alpha » (2 votes), « Béta » (2 votes) ; après correction « Béta » (2 votes)."}, "reproducibility": {"proofHash": "2b938535a0c2ccffbf6465d4fd90eef50e17b707cd581905ca9de8fc20b8367f", "sourceRevision": "votes-2b938535a0c2ccff", "engineVersion": "1.0.0"}}

const REVIEW = {
  reviewId: 'rev_2b938535a0c2ccffbf6465d4fd90eef5',
  caseId: 'case-hof-ranking',
  ruleType: 'rank_dedupe_votes',
  proofHash: RESULT.reproducibility.proofHash,
  createdAt: '2026-12-04T01:00:00.000Z',
}
const SHORT_HASH = `${RESULT.reproducibility.proofHash.slice(0, 12)}…`
const DEFAULT_REASON = 'Correction acceptée : doublon de vote exclu selon la règle un vote par visiteur et par pièce.'
const DISABLED = { ok: false, reason: 'disabled' }
const OFFLINE = { ok: false, reason: 'offline', message: 'Microservice Data Detective injoignable (Failed to fetch).' }

const exhibit = (id: string, title: string): Exhibit => ({
  id,
  title,
  year: 2030,
  room: 'sante',
  kind: 'imagined',
  summary: '',
  body: '',
  sources: [],
  addedBy: 'team',
})

interface StoredDecision {
  decisionId: string
  decision: 'accepted' | 'flagged'
  reason: string
  actor: string
  proofHash: string
  createdAt: string
  reviewId: string
}

/** In-memory twin of the microservice: what was posted is what /reviews/latest returns after a reload. */
function fakeService() {
  const state = { snapshot: null as { items: unknown[]; records: Vote[] } | null, decisions: [] as StoredDecision[] }
  api.isDetectiveEnabled.mockReturnValue(true)
  api.createRankingReview.mockImplementation(async (items: unknown[], records: Vote[]) => {
    state.snapshot = { items, records }
    return { ok: true, deduplicated: false, review: REVIEW, result: RESULT, latestDecision: state.decisions.at(-1) ?? null, decisions: [...state.decisions] }
  })
  api.submitReviewDecision.mockImplementation(async (reviewId: string, input: { decision: 'accepted' | 'flagged'; reason: string }) => {
    const decision: StoredDecision = {
      decisionId: `dec_${state.decisions.length + 1}`,
      decision: input.decision,
      reason: input.reason,
      actor: 'Jury BGH',
      proofHash: REVIEW.proofHash,
      createdAt: `2026-12-04T01:0${state.decisions.length + 1}:00.000Z`,
      reviewId,
    }
    state.decisions.push(decision)
    return { ok: true, deduplicated: false, decision, review: REVIEW, decisions: [...state.decisions] }
  })
  api.fetchLatestRankingReview.mockImplementation(async () =>
    state.snapshot
      ? {
          ok: true,
          found: true,
          review: REVIEW,
          snapshot: state.snapshot,
          result: RESULT,
          latestDecision: state.decisions.at(-1) ?? null,
          decisions: [...state.decisions],
        }
      : { ok: true, found: false },
  )
  return state
}

beforeEach(() => {
  museum.castVote.mockReset()
  museum.exhibits = [exhibit('a', 'Alpha'), exhibit('b', 'Béta')]
  museum.votes = [
    { voteId: 'v1', exhibitId: 'b', peerId: 'p1', at: 1000 },
    { voteId: 'v2', exhibitId: 'b', peerId: 'p2', at: 2000 },
    { voteId: 'v3', exhibitId: 'a', peerId: 'p3', at: 3000 },
  ]
  for (const mock of Object.values(api)) mock.mockReset()
  api.isDetectiveEnabled.mockReturnValue(false)
  api.fetchLatestRankingReview.mockResolvedValue(DISABLED)
  api.createRankingReview.mockResolvedValue(DISABLED)
  api.submitReviewDecision.mockResolvedValue(DISABLED)
})

const rowsOf = (list: HTMLElement) => within(list).getAllByRole('listitem').map((li) => li.textContent)
const ranking = () => rowsOf(screen.getByRole('list', { name: 'Classement' }))
const replay = () => fireEvent.click(screen.getByRole('button', { name: 'Rejouer un doublon' }))

describe('Panel (local mode, no VITE_DETECTIVE_URL)', () => {
  test('ranks exhibits and lists the source votes with the counting rule', () => {
    render(<Panel onClose={() => {}} />)
    expect(ranking()[0]).toContain('Béta')
    expect(screen.getByText(/un vote par visiteur et par pièce/i)).toBeTruthy()
    const table = within(screen.getByRole('region', { name: 'Votes sources' }))
    expect(table.getAllByRole('row')).toHaveLength(4)
    expect(table.getByText('v3')).toBeTruthy()
  })

  test('shows the local mode without calling the microservice', () => {
    render(<Panel onClose={() => {}} />)
    expect(screen.getByText('Mode local')).toBeTruthy()
    replay()
    expect(api.fetchLatestRankingReview).not.toHaveBeenCalled()
    expect(api.createRankingReview).not.toHaveBeenCalled()
    expect(screen.getByText('Calcul local')).toBeTruthy()
    expect(screen.getByText(/non calculée en mode local/)).toBeTruthy()
  })

  test('vote button casts a vote for that exhibit', () => {
    render(<Panel onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Voter pour Alpha' }))
    expect(museum.castVote).toHaveBeenCalledWith('a')
  })

  test('duplicate replay compares the initial ranking (with the duplicate) to the corrected one', () => {
    render(<Panel onClose={() => {}} />)
    replay()
    const before = rowsOf(screen.getByRole('list', { name: /^Avant/ }))
    const after = rowsOf(screen.getByRole('list', { name: /^Après/ }))
    expect(before[0]).toMatch(/Alpha.*2 votes/)
    expect(before[1]).toMatch(/Béta.*2 votes/)
    expect(after[0]).toMatch(/Béta.*2 votes/)
    expect(after[1]).toMatch(/Alpha.*1 vote/)
    expect(screen.getAllByText('(doublon)')).toHaveLength(1)
    expect(screen.getByText('Données sources préservées')).toBeTruthy()
    expect(within(screen.getByRole('list', { name: 'Votes fautifs' })).getByText('v3-doublon-1')).toBeTruthy()
    expect(screen.getByText(/−25 % par rapport au résultat initial/)).toBeTruthy()
  })

  test('accepting the correction ignores the duplicate in the ranking', () => {
    render(<Panel onClose={() => {}} />)
    replay()
    expect(ranking()[0]).toMatch(/Alpha.*2 votes/)
    fireEvent.click(screen.getByRole('button', { name: 'Accepter la correction' }))
    expect(ranking()[0]).toMatch(/Béta.*2 votes/)
    expect(ranking()[1]).toMatch(/Alpha.*1 vote/)
    expect(screen.getByText(DEFAULT_REASON)).toBeTruthy()
    expect(screen.getByText('Décision locale non persistée.')).toBeTruthy()
  })

  test('leaving it flagged requires a reason, then keeps it visible', () => {
    render(<Panel onClose={() => {}} />)
    replay()
    fireEvent.click(screen.getByRole('button', { name: 'Laisser signalé' }))
    expect(screen.getByRole('alert').textContent).toMatch(/raison/i)
    expect(document.activeElement).toBe(screen.getByLabelText(/Raison/))
    expect(screen.queryByText(/Doublon laissé signalé/)).toBeNull()

    fireEvent.change(screen.getByLabelText(/Raison/), { target: { value: 'Pair suspect, à vérifier' } })
    fireEvent.click(screen.getByRole('button', { name: 'Laisser signalé' }))
    expect(screen.getByText('Pair suspect, à vérifier')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(ranking()[0]).toMatch(/Alpha.*2 votes/)
  })

  test('a reason of 1 to 4 characters is refused, even to accept', () => {
    render(<Panel onClose={() => {}} />)
    replay()
    fireEvent.change(screen.getByLabelText(/Raison/), { target: { value: 'ok' } })
    fireEvent.click(screen.getByRole('button', { name: 'Accepter la correction' }))
    expect(screen.getByRole('alert').textContent).toMatch(/au moins 5 caractères/)
    expect(screen.queryByText(/Correction acceptée/)).toBeNull()
    expect(ranking()[0]).toMatch(/Alpha.*2 votes/)
  })

  test('replay is disabled without votes', () => {
    museum.votes = []
    render(<Panel onClose={() => {}} />)
    expect(screen.getByRole('button', { name: 'Rejouer un doublon' })).toHaveProperty('disabled', true)
    expect(screen.getByText('Il faut au moins un vote pour rejouer un doublon.')).toBeTruthy()
  })

  test('duplicates already in the votes (double click on Voter) can be checked directly', () => {
    museum.votes = [...museum.votes, { voteId: 'v4', exhibitId: 'b', peerId: 'p1', at: 1500 }]
    render(<Panel onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Contrôler les doublons détectés' }))
    expect(within(screen.getByRole('list', { name: 'Votes fautifs' })).getByText('v4')).toBeTruthy()
    expect(screen.queryByText(/Doublon injecté/)).toBeNull()
  })

  test('hides exhibits without votes until "Tout afficher"', () => {
    museum.exhibits = [...museum.exhibits, exhibit('c', 'Gamma'), exhibit('d', 'Delta')]
    render(<Panel onClose={() => {}} />)
    replay()
    expect(rowsOf(screen.getByRole('list', { name: /^Avant/ }))).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: /Tout afficher \(2 pièces sans vote\)/ }))
    expect(rowsOf(screen.getByRole('list', { name: /^Avant/ }))).toHaveLength(4)
  })
})

describe('Panel (connected to the Data Detective microservice)', () => {
  test('replay sends a sorted, complete snapshot and shows the computed proof', async () => {
    fakeService()
    render(<Panel onClose={() => {}} />)
    expect(await screen.findByText('Microservice Data Detective : connecté')).toBeTruthy()
    replay()
    expect(api.createRankingReview).toHaveBeenCalledWith(
      [
        { id: 'a', title: 'Alpha' },
        { id: 'b', title: 'Béta' },
      ],
      [
        { voteId: 'v1', exhibitId: 'b', peerId: 'p1', at: 1000 },
        { voteId: 'v2', exhibitId: 'b', peerId: 'p2', at: 2000 },
        { voteId: 'v3', exhibitId: 'a', peerId: 'p3', at: 3000 },
        { voteId: 'v3-doublon-1', exhibitId: 'a', peerId: 'p3', at: 3000 },
      ],
    )
    expect(await screen.findByText('Preuve du Data Detective')).toBeTruthy()
    expect(screen.getByText('Données sources préservées')).toBeTruthy()
    expect(screen.getByText(SHORT_HASH)).toBeTruthy()
    expect(screen.getByText(RESULT.comparison.impactExplanation)).toBeTruthy()
    expect(rowsOf(screen.getByRole('list', { name: /^Avant/ }))[0]).toMatch(/Alpha.*2 votes/)
    expect(rowsOf(screen.getByRole('list', { name: /^Après/ }))[0]).toMatch(/Béta.*2 votes/)
  })

  test('raw visitor hashes are relabelled p1, p2, … in first-vote order before reaching the Data Detective', async () => {
    const alice = 'f'.repeat(64)
    const bob = 'a'.repeat(64)
    museum.votes = [
      { voteId: 'w3', exhibitId: 'a', peerId: alice, at: 3000 },
      { voteId: 'w2', exhibitId: 'b', peerId: bob, at: 2000 },
      { voteId: 'w1', exhibitId: 'b', peerId: alice, at: 1000 },
    ]
    fakeService()
    render(<Panel onClose={() => {}} />)
    expect(await screen.findByText('Microservice Data Detective : connecté')).toBeTruthy()
    replay()
    const [, records] = api.createRankingReview.mock.calls[0] as [unknown, Vote[]]
    expect(records).toEqual([
      { voteId: 'w1', exhibitId: 'b', peerId: 'p1', at: 1000 },
      { voteId: 'w2', exhibitId: 'b', peerId: 'p2', at: 2000 },
      { voteId: 'w3', exhibitId: 'a', peerId: 'p1', at: 3000 },
      { voteId: 'w3-doublon-1', exhibitId: 'a', peerId: 'p1', at: 3000 },
    ])
    expect(JSON.stringify(api.createRankingReview.mock.calls)).not.toMatch(/f{64}|a{64}/)
  })

  test('accepting with an empty reason persists the explicit default motif', async () => {
    fakeService()
    render(<Panel onClose={() => {}} />)
    await screen.findByText('Microservice Data Detective : connecté')
    replay()
    await screen.findByText('Preuve du Data Detective')
    fireEvent.click(screen.getByRole('button', { name: 'Accepter la correction' }))
    expect(api.submitReviewDecision).toHaveBeenCalledWith(REVIEW.reviewId, {
      decision: 'accepted',
      reason: DEFAULT_REASON,
      baseDecisionId: null,
    })
    expect(await screen.findByText(/Enregistrée par Jury BGH/)).toBeTruthy()
    expect(screen.getByText('dec_1')).toBeTruthy()
    expect(ranking()[0]).toMatch(/Béta.*2 votes/)
    expect(screen.getByText(SHORT_HASH)).toBeTruthy()
  })

  test('a double click sends one decision; A -> B -> A sends three with chained bases', async () => {
    fakeService()
    const real = api.submitReviewDecision.getMockImplementation()!
    let release: () => void = () => {}
    api.submitReviewDecision.mockImplementationOnce(
      (...args: unknown[]) => new Promise((resolve) => (release = () => resolve(real(...(args as Parameters<typeof real>))))),
    )
    render(<Panel onClose={() => {}} />)
    await screen.findByText('Microservice Data Detective : connecté')
    replay()
    await screen.findByText('Preuve du Data Detective')
    const accept = screen.getByRole('button', { name: 'Accepter la correction' })
    fireEvent.click(accept)
    fireEvent.click(accept)
    expect(api.submitReviewDecision).toHaveBeenCalledTimes(1)
    expect(accept).toHaveProperty('disabled', true)
    await act(async () => release())
    await screen.findByText('dec_1')

    fireEvent.change(screen.getByLabelText(/Raison/), { target: { value: 'Finalement, pair à vérifier' } })
    fireEvent.click(screen.getByRole('button', { name: 'Laisser signalé' }))
    await screen.findByText('dec_2')
    fireEvent.click(screen.getByRole('button', { name: 'Accepter la correction' }))
    await screen.findByText('dec_3')

    const bases = api.submitReviewDecision.mock.calls.map(([, input]) => [input.decision, input.baseDecisionId])
    expect(bases).toEqual([
      ['accepted', null],
      ['flagged', 'dec_1'],
      ['accepted', 'dec_2'],
    ])
    expect(screen.getByText('Historique des décisions (3)')).toBeTruthy()
  })

  test('after a reload (unmount + mount, votes back to []) the decision, reason and proofHash come back', async () => {
    fakeService()
    const first = render(<Panel onClose={() => {}} />)
    await screen.findByText('Microservice Data Detective : connecté')
    replay()
    await screen.findByText('Preuve du Data Detective')
    fireEvent.change(screen.getByLabelText(/Raison/), { target: { value: 'Pair suspect, à vérifier' } })
    fireEvent.click(screen.getByRole('button', { name: 'Laisser signalé' }))
    await screen.findByText(/Enregistrée par Jury BGH/)
    first.unmount()

    museum.votes = []
    render(<Panel onClose={() => {}} />)
    const archive = within(await screen.findByRole('region', { name: 'Dernière vérification enregistrée' }))
    expect(api.fetchLatestRankingReview).toHaveBeenCalledTimes(2)
    expect(archive.getByText('Doublon laissé signalé')).toBeTruthy()
    expect(archive.getByText('Pair suspect, à vérifier')).toBeTruthy()
    expect(archive.getByText(/Par Jury BGH/)).toBeTruthy()
    expect(archive.getByText(SHORT_HASH)).toBeTruthy()
    expect(archive.getByText('4 votes')).toBeTruthy()
    expect(archive.getByText('3 votes')).toBeTruthy()
    expect(rowsOf(archive.getByRole('list', { name: /^Initial archivé/ }))[0]).toMatch(/Alpha.*2 votes/)
    expect(rowsOf(archive.getByRole('list', { name: /^Corrigé archivé/ }))[0]).toMatch(/Béta.*2 votes/)
    expect(within(archive.getByRole('region', { name: 'Votes de l’instantané archivé' })).getByText('v3-doublon-1')).toBeTruthy()
    expect(archive.queryByText(/version antérieure/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Rejouer un doublon' })).toHaveProperty('disabled', true)
  })

  test('live votes that differ from the archived snapshot are announced as a newer ranking', async () => {
    const state = fakeService()
    state.snapshot = { items: [], records: [{ voteId: 'old', exhibitId: 'a', peerId: 'p9', at: 1 }] }
    state.decisions.push({
      decisionId: 'dec_1',
      decision: 'accepted',
      reason: DEFAULT_REASON,
      actor: 'Jury BGH',
      proofHash: REVIEW.proofHash,
      createdAt: '2026-12-04T01:01:00.000Z',
      reviewId: REVIEW.reviewId,
    })
    render(<Panel onClose={() => {}} />)
    const archive = within(await screen.findByRole('region', { name: 'Dernière vérification enregistrée' }))
    expect(archive.getByText('Correction acceptée')).toBeTruthy()
    expect(archive.getByText(/porte sur une version antérieure du classement/)).toBeTruthy()
  })

  test('offline service: local fallback, decision applied but not persisted', async () => {
    api.isDetectiveEnabled.mockReturnValue(true)
    api.fetchLatestRankingReview.mockResolvedValue(OFFLINE)
    api.createRankingReview.mockResolvedValue(OFFLINE)
    render(<Panel onClose={() => {}} />)
    expect(await screen.findByText('Mode local hors ligne : décision non persistée')).toBeTruthy()
    replay()
    expect(await screen.findByText('Calcul local')).toBeTruthy()
    expect(api.createRankingReview).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Accepter la correction' }))
    expect(api.submitReviewDecision).not.toHaveBeenCalled()
    expect(screen.getByText('Décision locale non persistée.')).toBeTruthy()
    expect(ranking()[0]).toMatch(/Béta.*2 votes/)
  })

  test('a refused decision (HTTP error) is reported and stays local', async () => {
    fakeService()
    api.submitReviewDecision.mockResolvedValueOnce({ ok: false, reason: 'http', status: 409, code: 'IDEMPOTENCY_CONFLICT', message: 'Clé déjà utilisée.' })
    render(<Panel onClose={() => {}} />)
    await screen.findByText('Microservice Data Detective : connecté')
    replay()
    await screen.findByText('Preuve du Data Detective')
    fireEvent.click(screen.getByRole('button', { name: 'Accepter la correction' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Clé déjà utilisée/)
    expect(screen.getByText('Décision locale non persistée.')).toBeTruthy()
  })
})
