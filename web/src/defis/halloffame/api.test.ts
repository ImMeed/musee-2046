import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import {
  RANKING_CASE_ID,
  createRankingReview,
  decisionIdempotencyKey,
  fetchLatestRankingReview,
  getDetectiveUrl,
  isDetectiveEnabled,
  submitReviewDecision,
} from './api'

// Real output of the Data Detective engine (`replayRanking`) for the votes below.
const RESULT = {"sourceDataPreserved": true, "rule": {"ruleType": "rank_dedupe_votes", "label": "Classement par votes avec déduplication (peerId, exhibitId)", "description": "Un même visiteur (peerId) ne compte qu'une fois par pièce (exhibitId) : le vote le plus ancien (at croissant, puis voteId) est conservé, les suivants sont exclus du classement corrigé. Les votes portant sur une pièce inconnue sont ignorés.", "config": {"unit": "votes"}}, "anomaly": {"type": "duplicate", "severity": "high", "summary": "1 vote en double détecté : v3-doublon-1 duplique v3 (visiteur p3, pièce a).", "detectionRule": "Un même visiteur (peerId) ne compte qu'une fois par pièce (exhibitId) : le vote le plus ancien (at croissant, puis voteId) est conservé, les suivants sont exclus du classement corrigé. Les votes portant sur une pièce inconnue sont ignorés.", "faultyRecords": [{"recordId": "v3-doublon-1", "issue": "duplicate", "duplicateOf": "v3", "reason": "Vote répété du visiteur p3 pour « Alpha » : le premier vote (v3) est conservé, celui-ci est exclu du classement corrigé.", "excludedValue": 1, "record": {"voteId": "v3-doublon-1", "exhibitId": "a", "peerId": "p3", "at": 3000}}], "affectedReferenceRecords": [{"recordId": "v3", "role": "canonical", "note": "Vote canonique conservé (premier vote du visiteur p3 pour « Alpha »).", "value": 1, "record": {"voteId": "v3", "exhibitId": "a", "peerId": "p3", "at": 3000}}]}, "ignoredRecords": [], "ranking": {"before": [{"exhibitId": "a", "title": "Alpha", "count": 2, "rank": 1}, {"exhibitId": "b", "title": "Béta", "count": 2, "rank": 1}], "after": [{"exhibitId": "b", "title": "Béta", "count": 2, "rank": 1}, {"exhibitId": "a", "title": "Alpha", "count": 1, "rank": 2}], "changed": true}, "comparison": {"initialValue": 4, "estimatedCorrectedValue": 3, "delta": -1, "deltaPercent": -25, "percentBase": "initial", "unit": "votes", "initialRecordCount": 4, "correctedRecordCount": 3, "impactExplanation": "Le vote répété (v3-doublon-1 → v3) est compté en plus du premier vote du même visiteur : le total estimé corrigé est 3 votes au lieu de 4 votes (écart -1 vote, -25 % par rapport au total initial). Le classement change : en tête avant correction « Alpha » (2 votes), « Béta » (2 votes) ; après correction « Béta » (2 votes)."}, "reproducibility": {"proofHash": "2b938535a0c2ccffbf6465d4fd90eef50e17b707cd581905ca9de8fc20b8367f", "sourceRevision": "votes-2b938535a0c2ccff", "engineVersion": "1.0.0"}}

const ITEMS = [
  { id: 'a', title: 'Alpha' },
  { id: 'b', title: 'Béta' },
]
const VOTES = [
  { voteId: 'v1', exhibitId: 'b', peerId: 'p1', at: 1000 },
  { voteId: 'v2', exhibitId: 'b', peerId: 'p2', at: 2000 },
  { voteId: 'v3', exhibitId: 'a', peerId: 'p3', at: 3000 },
  { voteId: 'v3-doublon-1', exhibitId: 'a', peerId: 'p3', at: 3000 },
]
const REVIEW = {
  reviewId: 'rev_2b938535a0c2ccffbf6465d4fd90eef5',
  caseId: RANKING_CASE_ID,
  ruleType: 'rank_dedupe_votes',
  proofHash: RESULT.reproducibility.proofHash,
  createdAt: '2026-12-04T01:00:00.000Z',
}
const DECISION = {
  decisionId: 'dec_1',
  caseId: RANKING_CASE_ID,
  decision: 'flagged',
  reason: 'Pair suspect, à vérifier',
  actor: 'Jury BGH',
  initialValue: 4,
  estimatedCorrectedValue: 3,
  delta: -1,
  proofHash: REVIEW.proofHash,
  idempotencyKey: 'hof-x',
  createdAt: '2026-12-04T01:01:00.000Z',
  reviewId: REVIEW.reviewId,
}

const BASE = 'http://127.0.0.1:4000'
const fetchMock = vi.fn<typeof fetch>()

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function sentRequest(index = 0) {
  const [url, init] = fetchMock.mock.calls[index]
  return { url: String(url), init: init ?? {}, body: JSON.parse(String(init?.body ?? 'null')) as unknown }
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('VITE_DETECTIVE_URL', ` ${BASE}/ `)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('configuration', () => {
  test('trims the URL and drops the trailing slash', () => {
    expect(getDetectiveUrl()).toBe(BASE)
    expect(isDetectiveEnabled()).toBe(true)
  })

  test('empty URL disables every call without touching fetch', async () => {
    vi.stubEnv('VITE_DETECTIVE_URL', '   ')
    expect(isDetectiveEnabled()).toBe(false)
    expect(await createRankingReview(ITEMS, VOTES)).toEqual({ ok: false, reason: 'disabled' })
    expect(await fetchLatestRankingReview()).toEqual({ ok: false, reason: 'disabled' })
    expect(await submitReviewDecision(REVIEW.reviewId, { decision: 'accepted', reason: 'Correction acceptée' })).toEqual({
      ok: false,
      reason: 'disabled',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('createRankingReview', () => {
  test('sends exactly the contract fields and parses a 201', async () => {
    fetchMock.mockResolvedValueOnce(
      reply(201, { deduplicated: false, review: REVIEW, result: RESULT, latestDecision: null, decisions: [] }),
    )
    const withExtras = VOTES.map((vote) => ({ ...vote, extra: 'ignored' }))
    const itemsWithExtras = ITEMS.map((item) => ({ ...item, year: 2030 }))
    const res = await createRankingReview(itemsWithExtras, withExtras)

    const { url, init, body } = sentRequest()
    expect(url).toBe(`${BASE}/api/v1/reviews`)
    expect(init.method).toBe('POST')
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json')
    expect(body).toEqual({ caseId: RANKING_CASE_ID, ruleType: 'rank_dedupe_votes', items: ITEMS, records: VOTES, config: { unit: 'votes' } })

    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.deduplicated).toBe(false)
    expect(res.review).toEqual(REVIEW)
    expect(res.result.sourceDataPreserved).toBe(true)
    expect(res.result.anomaly.faultyRecords).toEqual([
      { recordId: 'v3-doublon-1', duplicateOf: 'v3', reason: RESULT.anomaly.faultyRecords[0].reason },
    ])
    expect(res.result.ranking.before[0]).toEqual({ exhibitId: 'a', title: 'Alpha', count: 2, rank: 1 })
    expect(res.result.ranking.after[0]).toEqual({ exhibitId: 'b', title: 'Béta', count: 2, rank: 1 })
    expect(res.result.comparison).toMatchObject({ initialValue: 4, estimatedCorrectedValue: 3, delta: -1, deltaPercent: -25 })
    expect(res.result.reproducibility.proofHash).toBe(REVIEW.proofHash)
  })

  test('parses a deduplicated 200 with its earlier decisions', async () => {
    fetchMock.mockResolvedValueOnce(
      reply(200, { deduplicated: true, review: REVIEW, result: RESULT, latestDecision: DECISION, decisions: [DECISION] }),
    )
    const res = await createRankingReview(ITEMS, VOTES)
    expect(res.ok && res.deduplicated).toBe(true)
    expect(res.ok && res.latestDecision?.reason).toBe('Pair suspect, à vérifier')
    expect(res.ok && res.decisions).toHaveLength(1)
  })

  test('a 422 becomes an http failure with the service error', async () => {
    fetchMock.mockResolvedValueOnce(
      reply(422, { error: { code: 'VALIDATION_ERROR', message: 'Champ inconnu « extra ».', details: { field: 'records[0].extra' } } }),
    )
    expect(await createRankingReview(ITEMS, VOTES)).toEqual({
      ok: false,
      reason: 'http',
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Champ inconnu « extra ».',
    })
  })

  test('an unexpected body is reported, not thrown', async () => {
    fetchMock.mockResolvedValueOnce(reply(201, { deduplicated: false, review: REVIEW, result: { ...RESULT, ranking: null } }))
    const res = await createRankingReview(ITEMS, VOTES)
    expect(res).toMatchObject({ ok: false, reason: 'http', status: 201, code: 'INVALID_RESPONSE' })
  })

  test('a network error means offline', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const res = await createRankingReview(ITEMS, VOTES)
    expect(res).toMatchObject({ ok: false, reason: 'offline' })
    expect(!res.ok && res.reason === 'offline' && res.message).toMatch(/injoignable/)
  })

  test('a timeout means offline', async () => {
    fetchMock.mockRejectedValueOnce(new DOMException('The operation timed out.', 'TimeoutError'))
    const res = await createRankingReview(ITEMS, VOTES)
    expect(!res.ok && res.reason === 'offline' && res.message).toMatch(/4 s/)
  })
})

describe('fetchLatestRankingReview', () => {
  test('404 REVIEW_NOT_FOUND means no review yet', async () => {
    fetchMock.mockResolvedValueOnce(reply(404, { error: { code: 'REVIEW_NOT_FOUND', message: 'Revue introuvable.' } }))
    expect(await fetchLatestRankingReview()).toEqual({ ok: true, found: false })
    expect(sentRequest().url).toBe(`${BASE}/api/v1/cases/case-hof-ranking/reviews/latest`)
  })

  test('another 404 (wrong URL) stays an http failure', async () => {
    fetchMock.mockResolvedValueOnce(reply(404, { error: { code: 'NOT_FOUND', message: 'Route inconnue.' } }))
    expect(await fetchLatestRankingReview()).toMatchObject({ ok: false, reason: 'http', status: 404, code: 'NOT_FOUND' })
  })

  test('200 returns the review, its snapshot, result and decisions', async () => {
    fetchMock.mockResolvedValueOnce(
      reply(200, {
        review: REVIEW,
        snapshot: { ruleType: 'rank_dedupe_votes', items: ITEMS, records: VOTES, config: { unit: 'votes' } },
        result: RESULT,
        latestDecision: DECISION,
        decisions: [DECISION],
      }),
    )
    const res = await fetchLatestRankingReview()
    expect(res.ok && res.found).toBe(true)
    if (!res.ok || !res.found) return
    expect(res.snapshot).toEqual({ items: ITEMS, records: VOTES })
    expect(res.latestDecision).toMatchObject({ decision: 'flagged', reason: 'Pair suspect, à vérifier', actor: 'Jury BGH' })
    expect(res.review.proofHash).toBe(RESULT.reproducibility.proofHash)
  })

  test('network error means offline', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect(await fetchLatestRankingReview()).toMatchObject({ ok: false, reason: 'offline' })
  })
})

describe('submitReviewDecision', () => {
  const input = { decision: 'flagged' as const, reason: 'Pair suspect, à vérifier', baseDecisionId: null }

  test('201: posts the decision with a deterministic Idempotency-Key', async () => {
    fetchMock.mockResolvedValueOnce(reply(201, { deduplicated: false, decision: DECISION, review: REVIEW, decisions: [DECISION] }))
    const res = await submitReviewDecision(REVIEW.reviewId, input)
    const { url, init, body } = sentRequest()
    expect(url).toBe(`${BASE}/api/v1/reviews/${REVIEW.reviewId}/decisions`)
    expect(body).toEqual({ decision: 'flagged', reason: 'Pair suspect, à vérifier' })
    expect(new Headers(init.headers).get('Idempotency-Key')).toBe(decisionIdempotencyKey(REVIEW.reviewId, input))
    expect(res).toMatchObject({ ok: true, deduplicated: false, decision: { decisionId: 'dec_1', decision: 'flagged' } })
  })

  test('200: a replayed double click is reported as deduplicated', async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { deduplicated: true, decision: DECISION, review: REVIEW, decisions: [DECISION] }))
    const res = await submitReviewDecision(REVIEW.reviewId, { ...input, actor: 'Jury' })
    expect(res.ok && res.deduplicated).toBe(true)
    expect(sentRequest().body).toEqual({ decision: 'flagged', reason: 'Pair suspect, à vérifier', actor: 'Jury' })
  })

  test('409 and 422 become http failures', async () => {
    fetchMock.mockResolvedValueOnce(reply(409, { error: { code: 'IDEMPOTENCY_CONFLICT', message: 'Clé déjà utilisée.' } }))
    expect(await submitReviewDecision(REVIEW.reviewId, input)).toEqual({
      ok: false,
      reason: 'http',
      status: 409,
      code: 'IDEMPOTENCY_CONFLICT',
      message: 'Clé déjà utilisée.',
    })
    fetchMock.mockResolvedValueOnce(reply(422, { error: { code: 'VALIDATION_ERROR', message: 'Le motif est obligatoire.' } }))
    expect(await submitReviewDecision(REVIEW.reviewId, { ...input, reason: 'abc' })).toMatchObject({
      reason: 'http',
      status: 422,
      code: 'VALIDATION_ERROR',
    })
  })

  test('an error body that is not JSON still yields a code', async () => {
    fetchMock.mockResolvedValueOnce(new Response('Bad gateway', { status: 502 }))
    expect(await submitReviewDecision(REVIEW.reviewId, input)).toMatchObject({ reason: 'http', status: 502, code: 'HTTP_502' })
  })

  test('network error means offline', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect(await submitReviewDecision(REVIEW.reviewId, input)).toMatchObject({ ok: false, reason: 'offline' })
  })
})

describe('decisionIdempotencyKey', () => {
  const key = (overrides: Partial<Parameters<typeof decisionIdempotencyKey>[1]> = {}) =>
    decisionIdempotencyKey(REVIEW.reviewId, { decision: 'accepted', reason: 'Doublon exclu.', baseDecisionId: null, ...overrides })

  test('same click twice gives the same printable key; spaces and case do not matter', () => {
    expect(key()).toBe(key())
    expect(key({ reason: '  doublon   EXCLU. ' })).toBe(key())
    expect(key()).toMatch(/^hof-[0-9a-f]{16}-[0-9a-f]{16}$/)
    expect(key({ baseDecisionId: undefined })).toBe(key({ baseDecisionId: 'initial' }))
  })

  test('A -> B -> A gets a fresh key because the base decision changed', () => {
    const first = key()
    const second = key({ decision: 'flagged', baseDecisionId: 'dec_1' })
    const third = key({ baseDecisionId: 'dec_2' })
    expect(new Set([first, second, third]).size).toBe(3)
  })

  test('changes with the review, the reason and the actor', () => {
    expect(decisionIdempotencyKey('rev_other', { decision: 'accepted', reason: 'Doublon exclu.' })).not.toBe(key())
    expect(key({ reason: 'Autre motif.' })).not.toBe(key())
    expect(key({ actor: 'Jury' })).not.toBe(key())
  })
})
