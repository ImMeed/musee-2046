import { describe, expect, it, vi } from 'vitest';
import {
  fetchLatestPlanetReview,
  fetchPlanetReview,
  loadLastPlanetReviewId,
  loadPlanetDecision,
  PLANET_CASE_ID,
  PLANET_CONFIG,
  PLANET_RULE_TYPE,
  PlanetCheckError,
  planetDecisionIdempotencyKey,
  saveLastPlanetReviewId,
  savePlanetDecision,
  submitPlanetDecision,
  verifyPlanetDuplicates,
  type PlanetVerdict,
} from './planetDetective';
import type { PlanetRecord } from './planets';

const records: readonly PlanetRecord[] = [
  { recordId: 'planete-a', planetName: 'Europa', value: 1, gallery: 'solar-system' },
  { recordId: 'planete-b', planetName: 'Europa', value: 1, gallery: 'solar-system' },
  { recordId: 'planete-c', planetName: 'Titan', value: 1, gallery: 'solar-system' },
];

const proofHash = 'a'.repeat(64);
const reviewId = `rev_${'a'.repeat(32)}`;
const serviceUrl = 'https://detective.example';

const remoteDecision = {
  decisionId: 'dec_1',
  caseId: PLANET_CASE_ID,
  decision: 'flagged',
  reason: 'deux Europa',
  actor: 'Ada',
  initialValue: 3,
  estimatedCorrectedValue: 2,
  delta: -1,
  proofHash,
  idempotencyKey: null,
  createdAt: '2026-12-04T10:00:00.000Z',
  reviewId,
};

const reviewResult = () => ({
  sourceDataPreserved: true,
  anomaly: {
    summary: '1 doublon exact détecté',
    faultyRecords: [
      {
        recordId: 'planete-b',
        issue: 'duplicate',
        reason: 'Doublon exact de planete-a sur (planetName = "Europa").',
        duplicateOf: 'planete-a',
        excludedValue: 1,
      },
    ],
  },
  comparison: {
    initialValue: 3,
    estimatedCorrectedValue: 2,
    delta: -1,
    deltaPercent: -33.33,
    impactExplanation: 'Une planète comptée deux fois.',
  },
  reproducibility: { proofHash },
});

const reviewMeta = () => ({
  reviewId,
  caseId: PLANET_CASE_ID,
  ruleType: 'sum_deduplicate',
  proofHash,
  createdAt: '2026-12-04T09:00:00.000Z',
});

const postBody = (latestDecision: unknown = null) => ({
  deduplicated: false,
  review: reviewMeta(),
  result: reviewResult(),
  latestDecision,
  decisions: latestDecision ? [latestDecision] : [],
});

const getBody = () => ({
  review: reviewMeta(),
  snapshot: { ruleType: 'sum_deduplicate', records, config: PLANET_CONFIG },
  result: reviewResult(),
  latestDecision: remoteDecision,
  decisions: [remoteDecision, { broken: true }],
});

const answering = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));

const offline = () => vi.fn<typeof fetch>(async () => Promise.reject(new TypeError('down')));

const memoryStore = () => {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
};

describe('planet case constants', () => {
  it('describes a sum_deduplicate review keyed on planetName', () => {
    expect(PLANET_CASE_ID).toBe('case-planet-duplicates');
    expect(PLANET_RULE_TYPE).toBe('sum_deduplicate');
    expect(PLANET_CONFIG).toEqual({
      valueField: 'value',
      recordIdField: 'recordId',
      uniqueKeyFields: ['planetName'],
      galleryField: 'gallery',
      unit: 'planètes',
      entityLabelSingular: 'planète',
      entityLabelPlural: 'planètes',
    });
  });
});

describe('verifyPlanetDuplicates with POST /api/v1/reviews', () => {
  it('posts only the whitelisted fields with safe fetch options', async () => {
    const fetcher = answering(postBody(), 201);
    const store = memoryStore();
    const leaky = records.map((record) => ({
      ...record,
      sessionId: 'secret-transport-id',
      publicKey: 'ed25519:secret',
    }));
    const verdict = await verifyPlanetDuplicates(leaky, { serviceUrl, fetcher, store });
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe('https://detective.example/api/v1/reviews');
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      redirect: 'error',
    });
    expect(init!.signal).toBeInstanceOf(AbortSignal);
    const sent = JSON.parse(init!.body as string) as Record<string, unknown>;
    expect(sent).toEqual({
      caseId: 'case-planet-duplicates',
      ruleType: 'sum_deduplicate',
      records,
      config: PLANET_CONFIG,
    });
    expect(init!.body).not.toContain('secret');
    expect(verdict).toMatchObject({
      source: 'service',
      proofHash,
      reviewId,
      deduplicated: false,
      latestDecision: null,
      summary: '1 doublon exact détecté',
      impactExplanation: 'Une planète comptée deux fois.',
    });
    expect(verdict.faultyRecords).toEqual([
      {
        recordId: 'planete-b',
        issue: 'duplicate',
        duplicateOf: 'planete-a',
        planetName: 'Europa',
        excludedValue: 1,
        reason: 'Doublon exact de planete-a sur (planetName = "Europa").',
      },
    ]);
    expect(verdict.comparison).toMatchObject({ estimatedCorrectedValue: 2, deltaPercent: -33.33, unit: 'planètes' });
    expect(loadLastPlanetReviewId(store)).toBe(reviewId);
  });

  it('reads a replayed review (200) and its latest decision', async () => {
    const verdict = await verifyPlanetDuplicates(records, {
      serviceUrl,
      fetcher: answering({ ...postBody(remoteDecision), deduplicated: true }),
      store: memoryStore(),
    });
    expect(verdict.deduplicated).toBe(true);
    expect(verdict.latestDecision).toMatchObject({ decisionId: 'dec_1', decision: 'flagged' });
  });

  it('sends nothing without a service URL', async () => {
    const fetcher = answering(postBody());
    const verdict = await verifyPlanetDuplicates(records, { fetcher });
    expect(fetcher).not.toHaveBeenCalled();
    expect(verdict.source).toBe('local');
    expect(verdict.proofHash).toMatch(/^[0-9a-f]{64}$/);
    expect(verdict.faultyRecords).toHaveLength(1);
  });

  it('short-circuits an empty sky without calling the service', async () => {
    const fetcher = answering({}, 422);
    const verdict = await verifyPlanetDuplicates([], { serviceUrl, fetcher });
    expect(fetcher).not.toHaveBeenCalled();
    expect(verdict).toMatchObject({ source: 'local', comparison: { initialValue: 0, deltaPercent: null } });
    expect(verdict.fallbackReason).toBeUndefined();
  });

  it.each([
    ['a transport id as record id', { recordId: 'tab-1' }],
    ['an invalid planet name', { planetName: '<b>Titan</b>' }],
    ['a padded planet name', { planetName: ' Titan' }],
    ['a value other than 1', { value: 2 }],
    ['another gallery', { gallery: 'hall' }],
  ])('refuses %s before any remote call', async (_name, patch) => {
    const fetcher = answering(postBody());
    const bad = [{ ...records[0]!, ...patch } as unknown as PlanetRecord];
    await expect(verifyPlanetDuplicates(bad, { serviceUrl, fetcher })).rejects.toBeInstanceOf(PlanetCheckError);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([404, 405, 501])('falls back locally when the service has no reviews (%i)', async (status) => {
    const verdict = await verifyPlanetDuplicates(records, { serviceUrl, fetcher: answering({}, status) });
    expect(verdict.source).toBe('local');
    expect(verdict.fallbackReason).toBe('Service sans revues : vérification locale.');
    expect(verdict.comparison.estimatedCorrectedValue).toBe(2);
  });

  it.each([
    ['a server error', answering({}, 500)],
    ['a network failure', offline()],
  ])('falls back to the local check on %s', async (_name, fetcher) => {
    const verdict = await verifyPlanetDuplicates(records, { serviceUrl, fetcher });
    expect(verdict.source).toBe('local');
    expect(verdict.fallbackReason).toBe('Service injoignable : vérification locale.');
    expect(verdict.comparison.estimatedCorrectedValue).toBe(2);
  });

  const tampered: Array<[string, (body: ReturnType<typeof postBody>) => void]> = [
    ['a reviewId not derived from the proof', (body) => (body.review.reviewId = `rev_${'b'.repeat(32)}`)],
    ['a review proofHash mismatch', (body) => (body.review.proofHash = 'c'.repeat(64))],
    ['another case', (body) => (body.review.caseId = 'case-soul-counter')],
    ['another rule', (body) => (body.review.ruleType = 'avg_exclude_missing')],
    ['mutated source data', (body) => (body.result.sourceDataPreserved = false)],
    ['a wrong initial value', (body) => (body.result.comparison.initialValue = 4)],
    ['a wrong corrected value', (body) => (body.result.comparison.estimatedCorrectedValue = 3)],
    ['a different duplicate', (body) => (body.result.anomaly.faultyRecords[0]!.duplicateOf = 'planete-c')],
    ['a missing duplicate', (body) => (body.result.anomaly.faultyRecords = [])],
    ['a malformed proofHash', (body) => (body.result.reproducibility.proofHash = 'nope')],
  ];
  it.each(tampered)('rejects a response with %s', async (_name, mutate) => {
    const body = postBody();
    mutate(body);
    const store = memoryStore();
    const verdict = await verifyPlanetDuplicates(records, { serviceUrl, fetcher: answering(body, 201), store });
    expect(verdict.source).toBe('local');
    expect(verdict.fallbackReason).toBe('Réponse du service inutilisable.');
    expect(loadLastPlanetReviewId(store)).toBeNull();
  });

  it('rejects a non-JSON success body', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response('<html>', { status: 200 }));
    const verdict = await verifyPlanetDuplicates(records, { serviceUrl, fetcher });
    expect(verdict.fallbackReason).toBe('Réponse du service inutilisable.');
  });

  it('falls back when the service is too slow to answer', async () => {
    const fetcher = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const verdict = await verifyPlanetDuplicates(records, { serviceUrl, fetcher, timeoutMs: 10 });
    expect(verdict.source).toBe('local');
  });

  it('applies the same timeout to a body that never ends', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response(new ReadableStream({ start: () => undefined }), { status: 201 }),
    );
    const verdict = await verifyPlanetDuplicates(records, { serviceUrl, fetcher, timeoutMs: 20 });
    expect(verdict.source).toBe('local');
    expect(verdict.fallbackReason).toBe('Service injoignable : vérification locale.');
  });

  it.each([400, 413, 415, 422])('surfaces a %i as a PlanetCheckError', async (status) => {
    await expect(
      verifyPlanetDuplicates(records, { serviceUrl, fetcher: answering({}, status) }),
    ).rejects.toThrow(PlanetCheckError);
  });

  it.each(['http://detective.example', 'https://user:pw@detective.example', 'ftp://localhost', 'not a url'])(
    'rejects the unsafe service address %s',
    async (url) => {
      const fetcher = answering(postBody());
      await expect(verifyPlanetDuplicates(records, { serviceUrl: url, fetcher })).rejects.toThrow(
        PlanetCheckError,
      );
      expect(fetcher).not.toHaveBeenCalled();
    },
  );

  it.each(['http://127.0.0.1:4000', 'http://localhost:4000/'])('allows plain http on %s', async (url) => {
    const fetcher = answering(postBody(), 201);
    await verifyPlanetDuplicates(records, { serviceUrl: url, fetcher, store: memoryStore() });
    expect(fetcher.mock.calls[0]![0]).toBe(`${url.replace(/\/$/, '')}/api/v1/reviews`);
  });
});

describe('fetchPlanetReview / fetchLatestPlanetReview', () => {
  it('reads a review by id, re-checks it, and lists its valid decisions', async () => {
    const fetcher = answering(getBody());
    const response = await fetchPlanetReview(reviewId, { serviceUrl, fetcher });
    expect(fetcher.mock.calls[0]![0]).toBe(`https://detective.example/api/v1/reviews/${reviewId}`);
    expect(fetcher.mock.calls[0]![1]).toMatchObject({ method: 'GET', credentials: 'omit', redirect: 'error' });
    expect(response.ok && response.found).toBe(true);
    if (!response.ok || !response.found) return;
    expect(response.verdict).toMatchObject({ source: 'service', reviewId, proofHash });
    expect(response.verdict.latestDecision?.decisionId).toBe('dec_1');
    expect(response.decisions).toHaveLength(1);
  });

  it('reads the latest review of the planet case', async () => {
    const fetcher = answering(getBody());
    const response = await fetchLatestPlanetReview({ serviceUrl, fetcher });
    expect(fetcher.mock.calls[0]![0]).toBe(
      'https://detective.example/api/v1/cases/case-planet-duplicates/reviews/latest',
    );
    expect(response).toMatchObject({ ok: true, found: true });
  });

  it('tells "no review yet" apart from "no reviews route"', async () => {
    const notFound = { error: { code: 'REVIEW_NOT_FOUND', message: 'Revue introuvable.' } };
    const noRoute = { error: { code: 'ROUTE_NOT_FOUND', message: 'Route introuvable.' } };
    expect(await fetchLatestPlanetReview({ serviceUrl, fetcher: answering(notFound, 404) })).toEqual({
      ok: true,
      found: false,
    });
    expect(await fetchLatestPlanetReview({ serviceUrl, fetcher: answering(noRoute, 404) })).toMatchObject({
      ok: false,
      status: 404,
    });
    expect(await fetchPlanetReview(reviewId, { serviceUrl, fetcher: answering({}, 501) })).toMatchObject({
      ok: false,
      status: 501,
    });
    expect(await fetchPlanetReview(reviewId, { serviceUrl, fetcher: answering({}, 503) })).toMatchObject({
      ok: false,
      status: 503,
    });
  });

  it('refuses a stored snapshot that does not match its result or leaks fields', async () => {
    const mismatch = getBody();
    mismatch.snapshot.records = [records[0]!, records[2]!];
    expect(await fetchPlanetReview(reviewId, { serviceUrl, fetcher: answering(mismatch) })).toMatchObject({
      ok: false,
      reason: 'Réponse du service inutilisable.',
    });
    const otherRule = getBody();
    otherRule.snapshot.ruleType = 'rank_dedupe_votes';
    expect(await fetchPlanetReview(reviewId, { serviceUrl, fetcher: answering(otherRule) })).toMatchObject({
      ok: false,
    });
    const unsafe = getBody();
    unsafe.snapshot.records = records.map((record) => ({ ...record, planetName: '<img>' }));
    expect(await fetchPlanetReview(reviewId, { serviceUrl, fetcher: answering(unsafe) })).toMatchObject({
      ok: false,
    });
  });

  it('never calls the service for an invalid id, a missing or unsafe URL, and survives offline', async () => {
    const fetcher = answering(getBody());
    expect(await fetchPlanetReview('../../cases', { serviceUrl, fetcher })).toMatchObject({ ok: false });
    expect(await fetchLatestPlanetReview({ fetcher })).toMatchObject({ ok: false });
    expect(await fetchLatestPlanetReview({ serviceUrl: 'http://evil.example', fetcher })).toMatchObject({
      ok: false,
    });
    expect(fetcher).not.toHaveBeenCalled();
    expect(await fetchLatestPlanetReview({ serviceUrl, fetcher: offline() })).toEqual({
      ok: false,
      reason: 'Service injoignable.',
    });
  });
});

describe('reload pointer', () => {
  it('restores the last review after a reload (F5) from localStorage', async () => {
    const verdict = await verifyPlanetDuplicates(records, { serviceUrl, fetcher: answering(postBody(), 201) });
    expect(localStorage.getItem('musee-2046-planet-review')).toBe(reviewId);
    await submitPlanetDecision(
      verdict,
      { choice: 'flagged', reason: 'deux Europa', author: 'Ada' },
      { serviceUrl, fetcher: answering({ decision: remoteDecision }, 201) },
    );

    // After the reload: only the pointer and the mirrored decision remain.
    const pointer = loadLastPlanetReviewId();
    expect(pointer).toBe(reviewId);
    const restored = await fetchPlanetReview(pointer!, { serviceUrl, fetcher: answering(getBody()) });
    expect(restored).toMatchObject({ ok: true, found: true, verdict: { reviewId, proofHash } });
    expect(loadPlanetDecision()).toMatchObject({ decisionId: 'dec_1', persisted: 'service', reviewId });
  });

  it('only stores well-formed review ids and ignores a corrupted pointer', () => {
    const store = memoryStore();
    expect(saveLastPlanetReviewId('rev_nope', store)).toBe(false);
    expect(loadLastPlanetReviewId(store)).toBeNull();
    store.setItem('musee-2046-planet-review', '../../x');
    expect(loadLastPlanetReviewId(store)).toBeNull();
    expect(saveLastPlanetReviewId(reviewId, store)).toBe(true);
    expect(loadLastPlanetReviewId(store)).toBe(reviewId);
  });
});

describe('planet decision on the device', () => {
  it('requires a reason to flag and survives a reload', async () => {
    const store = memoryStore();
    const verdict = await verifyPlanetDuplicates(records);
    expect(() => savePlanetDecision(verdict, { choice: 'flagged', author: 'moi' }, store)).toThrow(
      PlanetCheckError,
    );
    expect(loadPlanetDecision(store)).toBeNull();
    savePlanetDecision(verdict, { choice: 'flagged', reason: 'deux Europa', author: 'moi' }, store, 42);
    expect(loadPlanetDecision(store)).toMatchObject({
      choice: 'flagged',
      reason: 'deux Europa',
      author: 'moi',
      decidedAt: 42,
      proofHash: verdict.proofHash,
      persisted: 'local',
    });
  });

  it('accepts without a reason and ignores corrupted storage', async () => {
    const store = memoryStore();
    savePlanetDecision(await verifyPlanetDuplicates(records), { choice: 'accepted' }, store);
    expect(loadPlanetDecision(store)).toMatchObject({ choice: 'accepted', reason: '', author: 'Visiteur' });
    store.setItem('musee-2046-planet-decision', '{oops');
    expect(loadPlanetDecision(store)).toBeNull();
    store.setItem('musee-2046-planet-decision', JSON.stringify({ choice: 'maybe' }));
    expect(loadPlanetDecision(store)).toBeNull();
  });
});

describe('planetDecisionIdempotencyKey', () => {
  it('is deterministic, normalized, and tied to the base decision', () => {
    const key = planetDecisionIdempotencyKey(reviewId, { choice: 'flagged', reason: 'Deux  Europa ', author: 'Ada' });
    expect(key).toMatch(/^planets-[0-9a-f]{16}-[0-9a-f]{16}$/);
    expect(planetDecisionIdempotencyKey(reviewId, { choice: 'flagged', reason: 'deux europa', author: ' ada' })).toBe(
      key,
    );
    // NFC: a decomposed accent gives the same key as the composed one.
    expect(planetDecisionIdempotencyKey(reviewId, { choice: 'flagged', reason: 'Ganymède', author: 'Ada' })).toBe(
      planetDecisionIdempotencyKey(reviewId, { choice: 'flagged', reason: 'Ganymède', author: 'Ada' }),
    );
    expect(
      planetDecisionIdempotencyKey(reviewId, {
        choice: 'flagged',
        reason: 'deux europa',
        author: 'Ada',
        baseDecisionId: 'dec_1',
      }),
    ).not.toBe(key);
    expect(
      planetDecisionIdempotencyKey(reviewId, { choice: 'accepted', reason: 'deux europa', author: 'Ada' }),
    ).not.toBe(key);
    expect(
      planetDecisionIdempotencyKey(`rev_${'b'.repeat(32)}`, { choice: 'flagged', reason: 'deux europa', author: 'Ada' }),
    ).not.toBe(key);
  });
});

describe('submitPlanetDecision with POST /api/v1/reviews/:reviewId/decisions', () => {
  const serviceVerdict = async (): Promise<PlanetVerdict> =>
    verifyPlanetDuplicates(records, { serviceUrl, fetcher: answering(postBody(), 201), store: memoryStore() });

  it('records the decision on the review (201) and mirrors it on the device', async () => {
    const verdict = await serviceVerdict();
    const store = memoryStore();
    const fetcher = answering({ deduplicated: false, decision: remoteDecision, decisions: [remoteDecision] }, 201);
    const decision = await submitPlanetDecision(
      verdict,
      { choice: 'flagged', reason: '  deux Europa ', author: ' Ada ', baseDecisionId: 'dec_0' },
      { serviceUrl, fetcher, store, now: 99 },
    );
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe(`https://detective.example/api/v1/reviews/${reviewId}/decisions`);
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      redirect: 'error',
    });
    const headers = init!.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers['Idempotency-Key']).toBe(
      planetDecisionIdempotencyKey(reviewId, {
        choice: 'flagged',
        reason: 'deux Europa',
        author: 'Ada',
        baseDecisionId: 'dec_0',
      }),
    );
    expect(JSON.parse(init!.body as string)).toEqual({ decision: 'flagged', reason: 'deux Europa', actor: 'Ada' });
    expect(decision).toMatchObject({
      choice: 'flagged',
      reason: 'deux Europa',
      author: 'Ada',
      decidedAt: 99,
      reviewId,
      decisionId: 'dec_1',
      persisted: 'service',
    });
    expect(decision).not.toHaveProperty('fallbackReason');
    expect(loadPlanetDecision(store)).toMatchObject({ decisionId: 'dec_1', persisted: 'service', reviewId });
  });

  it('substitutes the default reason for an empty accept, on the request only', async () => {
    const fetcher = answering({ decision: { ...remoteDecision, decision: 'accepted' } }, 200);
    const decision = await submitPlanetDecision(
      await serviceVerdict(),
      { choice: 'accepted' },
      { serviceUrl, fetcher, store: memoryStore() },
    );
    expect(JSON.parse(fetcher.mock.calls[0]![1]!.body as string)).toEqual({
      decision: 'accepted',
      reason: 'Correction acceptée : doublon de nom de planète exclu.',
      actor: 'Visiteur',
    });
    expect(decision).toMatchObject({ reason: '', author: 'Visiteur', persisted: 'service' });
  });

  it.each([409, 422])('throws on a %i and stores nothing', async (status) => {
    const store = memoryStore();
    await expect(
      submitPlanetDecision(
        await serviceVerdict(),
        { choice: 'flagged', reason: 'deux Europa' },
        { serviceUrl, fetcher: answering({}, status), store },
      ),
    ).rejects.toBeInstanceOf(PlanetCheckError);
    expect(loadPlanetDecision(store)).toBeNull();
  });

  it.each([
    ['a missing review (404)', answering({ error: { code: 'REVIEW_NOT_FOUND' } }, 404)],
    ['a server error', answering({}, 503)],
    ['an unusable success body', answering({ decision: {} }, 201)],
    ['a network failure', offline()],
  ])('keeps the decision locally on %s', async (_name, fetcher) => {
    const store = memoryStore();
    const decision = await submitPlanetDecision(
      await serviceVerdict(),
      { choice: 'flagged', reason: 'deux Europa' },
      { serviceUrl, fetcher, store },
    );
    expect(decision.persisted).toBe('local');
    expect(decision.fallbackReason).toBeTruthy();
    expect(loadPlanetDecision(store)).toMatchObject({ persisted: 'local', reviewId });
  });

  it('keeps the decision locally when the verdict is local, without any request', async () => {
    const fetcher = answering({}, 201);
    const store = memoryStore();
    const decision = await submitPlanetDecision(
      await verifyPlanetDuplicates(records),
      { choice: 'flagged', reason: 'deux Europa', author: 'Ada' },
      { serviceUrl, fetcher, store },
    );
    expect(fetcher).not.toHaveBeenCalled();
    expect(decision).toMatchObject({ persisted: 'local', source: 'local' });
    expect(decision.fallbackReason).toBeUndefined();
  });

  it('validates the reason and the author before sending', async () => {
    const fetcher = answering({}, 201);
    const verdict = await serviceVerdict();
    const options = { serviceUrl, fetcher, store: memoryStore() };
    await expect(submitPlanetDecision(verdict, { choice: 'flagged', reason: 'non' }, options)).rejects.toThrow(
      PlanetCheckError,
    );
    await expect(submitPlanetDecision(verdict, { choice: 'flagged', reason: '   ' }, options)).rejects.toThrow(
      PlanetCheckError,
    );
    await expect(submitPlanetDecision(verdict, { choice: 'accepted', reason: 'ok' }, options)).rejects.toThrow(
      PlanetCheckError,
    );
    await expect(
      submitPlanetDecision(verdict, { choice: 'flagged', reason: 'x'.repeat(1_001) }, options),
    ).rejects.toThrow(PlanetCheckError);
    await expect(
      submitPlanetDecision(verdict, { choice: 'flagged', reason: 'deux Europa', author: 'a'.repeat(121) }, options),
    ).rejects.toThrow(PlanetCheckError);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
