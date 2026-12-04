import {
  checkPlanetDuplicates,
  planetSnapshotHash,
  type PlanetCheck,
  type PlanetDuplicate,
  type PlanetRecord,
} from './planets';
import { isValidPlanetName } from './validation';

/**
 * Optional Data Detective check of a frozen planet snapshot, and the
 * visitor's decision about it. Call it only on an explicit visitor action.
 * Only the four whitelisted record fields are sent, as a persisted review
 * (`POST /api/v1/reviews`); when the service cannot answer, the check runs
 * locally and the decision stays on this device.
 */

const DEFAULT_TIMEOUT_MS = 4_000;
const REVIEWS_PATH = 'api/v1/reviews';
const REVIEW_STORAGE_KEY = 'musee-2046-planet-review';
const DECISION_STORAGE_KEY = 'musee-2046-planet-decision';
const REVIEW_ID_PATTERN = /^rev_[0-9a-f]{32}$/;
const PROOF_HASH_PATTERN = /^[0-9a-f]{64}$/;
const RECORD_ID_PATTERN = /^planete-[a-z]+$/;
const TEXT_MAX = 1_000;
const REASON_MIN = 5;
const REASON_MAX = 1_000;
const ACTOR_MAX = 120;
const DEFAULT_ACTOR = 'Visiteur';
/** Sent to the service only, which requires a reason even to accept. */
const DEFAULT_ACCEPT_REASON = 'Correction acceptée : doublon de nom de planète exclu.';

export const PLANET_CASE_ID = 'case-planet-duplicates';
export const PLANET_RULE_TYPE = 'sum_deduplicate';
export const PLANET_CONFIG = {
  valueField: 'value',
  recordIdField: 'recordId',
  uniqueKeyFields: ['planetName'],
  galleryField: 'gallery',
  unit: 'planètes',
  entityLabelSingular: 'planète',
  entityLabelPlural: 'planètes',
} as const;

const FALLBACK_UNREACHABLE = 'Service injoignable : vérification locale.';
const FALLBACK_NO_REVIEWS = 'Service sans revues : vérification locale.';
const FALLBACK_UNUSABLE = 'Réponse du service inutilisable.';

/** Device storage for the decision and the last review pointer (localStorage by default). */
export type DecisionStore = Pick<Storage, 'getItem' | 'setItem'>;

export interface DetectiveOptions {
  /** Base URL of the Data Detective service. Without it nothing is sent. */
  readonly serviceUrl?: string;
  readonly timeoutMs?: number;
  readonly fetcher?: typeof fetch;
  readonly store?: DecisionStore;
}

/** A decision as recorded by the service on a review. Texts are rendered as text only. */
export interface RemotePlanetDecision {
  readonly decisionId: string;
  readonly decision: 'accepted' | 'flagged';
  readonly reason: string;
  readonly actor: string;
  readonly createdAt: string;
  readonly proofHash: string;
  readonly reviewId: string | null;
}

export interface PlanetVerdict extends PlanetCheck {
  readonly source: 'service' | 'local';
  /** The service proofHash, or the local snapshot hash. See `source`. */
  readonly proofHash: string;
  /** Service text, to be rendered as text only. */
  readonly summary?: string;
  readonly impactExplanation?: string;
  /** French, set when a configured service could not be used. */
  readonly fallbackReason?: string;
  /** Persisted review on the service (`rev_` + 32 hex), when `source` is `service`. */
  readonly reviewId?: string;
  /** True when the service already knew this exact snapshot. */
  readonly deduplicated?: boolean;
  readonly latestDecision?: RemotePlanetDecision | null;
}

export type PlanetReviewResponse =
  | { readonly ok: true; readonly found: false }
  | {
      readonly ok: true;
      readonly found: true;
      readonly verdict: PlanetVerdict;
      readonly decisions: readonly RemotePlanetDecision[];
    }
  | { readonly ok: false; readonly reason: string; readonly status?: number };

export interface PlanetDecision {
  readonly choice: 'accepted' | 'flagged';
  readonly reason: string;
  readonly author: string;
  readonly decidedAt: number;
  readonly comparison: PlanetCheck['comparison'];
  readonly proofHash: string;
  readonly source: PlanetVerdict['source'];
  /** Service review the decision belongs to, if any. */
  readonly reviewId?: string;
  /** Service decision id, once the service recorded it. */
  readonly decisionId?: string;
  /** Where the decision lives: on the service (mirrored here) or on this device only. */
  readonly persisted?: 'service' | 'local';
}

export interface PlanetDecisionInput {
  readonly choice: PlanetDecision['choice'];
  readonly reason?: string;
  readonly author?: string;
  /** Decision this one revises, if any. Part of the idempotency key only. */
  readonly baseDecisionId?: string | null;
}

/** The service refused the snapshot or the decision; the message is French and safe to display. */
export class PlanetCheckError extends Error {}

/* ------------------------------ Transport ------------------------------ */

/** Service URL joined with `path`. HTTPS only, except plain HTTP on the local machine. */
function serviceEndpoint(serviceUrl: string, path: string): string {
  let base: URL;
  try {
    base = new URL(serviceUrl.endsWith('/') ? serviceUrl : `${serviceUrl}/`);
  } catch {
    throw new PlanetCheckError('Adresse du service de vérification invalide.');
  }
  const local = base.hostname === 'localhost' || base.hostname === '127.0.0.1';
  if (
    base.username ||
    base.password ||
    !(base.protocol === 'https:' || (local && base.protocol === 'http:'))
  ) {
    throw new PlanetCheckError('Adresse du service de vérification invalide.');
  }
  return new URL(path, base).href;
}

interface ServiceReply {
  readonly status: number;
  /** Parsed JSON body, or `undefined` when the body is not JSON. */
  readonly body: unknown;
}

class ServiceTimeout extends Error {}

/**
 * One request to the service. A single timer covers both the response and its
 * body, even with a fetcher that ignores the abort signal. Rejects on network
 * failure or timeout.
 */
async function requestService(
  url: string,
  init: {
    readonly method: 'GET' | 'POST';
    readonly headers?: Record<string, string>;
    readonly body?: string;
  },
  options: DetectiveOptions,
): Promise<ServiceReply> {
  const fetcher = options.fetcher ?? fetch;
  const abort = new AbortController();
  const timedOut = new Promise<never>((_resolve, reject) => {
    abort.signal.addEventListener('abort', () => reject(new ServiceTimeout()), { once: true });
  });
  timedOut.catch(() => undefined);
  const timer = setTimeout(() => abort.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    const response = await Promise.race([
      fetcher(url, {
        method: init.method,
        headers: init.headers,
        body: init.body,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        redirect: 'error',
        signal: abort.signal,
      }),
      timedOut,
    ]);
    let body: unknown;
    try {
      body = await Promise.race([response.json() as Promise<unknown>, timedOut]);
    } catch (error) {
      if (error instanceof ServiceTimeout || abort.signal.aborted) throw error;
      body = undefined;
    }
    return { status: response.status, body };
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------- Parsing ------------------------------- */

const asObject = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const optionalText = (value: unknown): string | undefined =>
  typeof value === 'string' ? value.slice(0, TEXT_MAX) : undefined;

const errorCode = (body: unknown): unknown => asObject(asObject(body).error).code;

/** Throws unless every record carries exactly the four whitelisted snapshot fields. */
function assertWhitelisted(records: readonly PlanetRecord[]): void {
  for (const record of records as readonly unknown[]) {
    const { recordId, planetName, value, gallery } = asObject(record);
    if (
      typeof recordId !== 'string' ||
      !RECORD_ID_PATTERN.test(recordId) ||
      !isValidPlanetName(planetName) ||
      value !== 1 ||
      gallery !== 'solar-system'
    ) {
      throw new PlanetCheckError(
        'Instantané refusé : seules des fiches de planètes du système solaire peuvent être vérifiées.',
      );
    }
  }
}

/** Rebuilt field by field so that nothing else can leave the device. */
function whitelisted(records: readonly PlanetRecord[]): PlanetRecord[] {
  return records.map(({ recordId, planetName, value, gallery }) => ({
    recordId,
    planetName,
    value,
    gallery,
  }));
}

function isWhitelisted(records: readonly PlanetRecord[]): boolean {
  try {
    assertWhitelisted(records);
    return true;
  } catch {
    return false;
  }
}

function parseRemoteDecision(value: unknown): RemotePlanetDecision | null {
  const { decisionId, decision, reason, actor, createdAt, proofHash, reviewId } = asObject(value);
  if (
    typeof decisionId !== 'string' ||
    (decision !== 'accepted' && decision !== 'flagged') ||
    typeof reason !== 'string' ||
    typeof actor !== 'string' ||
    typeof createdAt !== 'string' ||
    typeof proofHash !== 'string' ||
    !(reviewId === null || reviewId === undefined || typeof reviewId === 'string')
  ) {
    return null;
  }
  return {
    decisionId: decisionId.slice(0, 200),
    decision,
    reason: reason.slice(0, TEXT_MAX),
    actor: actor.slice(0, 200),
    createdAt: createdAt.slice(0, 64),
    proofHash: proofHash.slice(0, 128),
    reviewId: typeof reviewId === 'string' ? reviewId.slice(0, 200) : null,
  };
}

function parseDecisions(value: unknown): RemotePlanetDecision[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(parseRemoteDecision)
    .filter((entry): entry is RemotePlanetDecision => entry !== null);
}

/**
 * Turn a review payload (`{ review, result, latestDecision }`) into a verdict,
 * only if it describes exactly `records` under the planet case and agrees
 * with the local check. Returns null otherwise.
 */
function reviewVerdict(records: readonly PlanetRecord[], payload: unknown): PlanetVerdict | null {
  const root = asObject(payload);
  const review = asObject(root.review);
  const result = asObject(root.result);
  const comparison = asObject(result.comparison);
  const anomaly = asObject(result.anomaly);
  const { proofHash } = asObject(result.reproducibility);
  if (
    typeof proofHash !== 'string' ||
    !PROOF_HASH_PATTERN.test(proofHash) ||
    review.reviewId !== `rev_${proofHash.slice(0, 32)}` ||
    review.proofHash !== proofHash ||
    review.caseId !== PLANET_CASE_ID ||
    review.ruleType !== PLANET_RULE_TYPE ||
    result.sourceDataPreserved !== true
  ) {
    return null;
  }
  const local = checkPlanetDuplicates(records);
  if (
    comparison.initialValue !== local.comparison.initialValue ||
    comparison.estimatedCorrectedValue !== local.comparison.estimatedCorrectedValue
  ) {
    return null;
  }
  const remoteFaulty = Array.isArray(anomaly.faultyRecords) ? anomaly.faultyRecords : [];
  if (remoteFaulty.length !== local.faultyRecords.length) return null;
  const reasons = new Map<string, string | undefined>();
  for (const entry of remoteFaulty) {
    const { recordId, duplicateOf, reason } = asObject(entry);
    if (typeof recordId !== 'string' || typeof duplicateOf !== 'string') return null;
    reasons.set(`${recordId}\u0000${duplicateOf}`, optionalText(reason));
  }
  const faultyRecords: PlanetDuplicate[] = [];
  for (const duplicate of local.faultyRecords) {
    const key = `${duplicate.recordId}\u0000${duplicate.duplicateOf}`;
    if (!reasons.has(key)) return null;
    const reason = reasons.get(key);
    faultyRecords.push(reason === undefined ? duplicate : { ...duplicate, reason });
  }
  const summary = optionalText(anomaly.summary);
  const impactExplanation = optionalText(comparison.impactExplanation);
  return {
    ...local,
    faultyRecords,
    source: 'service',
    proofHash,
    reviewId: review.reviewId,
    ...(summary === undefined ? {} : { summary }),
    ...(impactExplanation === undefined ? {} : { impactExplanation }),
    latestDecision: parseRemoteDecision(root.latestDecision),
  };
}

/* ------------------------- Last review pointer ------------------------- */

/** Remember the last service review on this device. Returns false if storage failed. */
export function saveLastPlanetReviewId(reviewId: string, store?: DecisionStore): boolean {
  if (!REVIEW_ID_PATTERN.test(reviewId)) return false;
  try {
    (store ?? localStorage).setItem(REVIEW_STORAGE_KEY, reviewId);
    return true;
  } catch {
    return false;
  }
}

export function loadLastPlanetReviewId(store?: DecisionStore): string | null {
  try {
    const value = (store ?? localStorage).getItem(REVIEW_STORAGE_KEY);
    return typeof value === 'string' && REVIEW_ID_PATTERN.test(value) ? value : null;
  } catch {
    return null;
  }
}

/* ------------------------------- Reviews ------------------------------- */

export async function verifyPlanetDuplicates(
  records: readonly PlanetRecord[],
  options: DetectiveOptions = {},
): Promise<PlanetVerdict> {
  const local = async (fallbackReason?: string): Promise<PlanetVerdict> => ({
    ...checkPlanetDuplicates(records),
    source: 'local',
    proofHash: await planetSnapshotHash(records),
    ...(fallbackReason ? { fallbackReason } : {}),
  });
  // The service refuses an empty snapshot (422); an empty sky needs no proof.
  if (!options.serviceUrl || records.length === 0) return local();
  assertWhitelisted(records);
  const url = serviceEndpoint(options.serviceUrl, REVIEWS_PATH);
  const sent = whitelisted(records);
  let reply: ServiceReply;
  try {
    reply = await requestService(
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseId: PLANET_CASE_ID,
          ruleType: PLANET_RULE_TYPE,
          records: sent,
          config: PLANET_CONFIG,
        }),
      },
      options,
    );
  } catch {
    return local(FALLBACK_UNREACHABLE);
  }
  const { status, body } = reply;
  if (status === 404 || status === 405 || status === 501) return local(FALLBACK_NO_REVIEWS);
  if (status === 400 || status === 413 || status === 415 || status === 422) {
    throw new PlanetCheckError(`Le service a refusé la vérification (erreur ${status}).`);
  }
  if (status !== 200 && status !== 201) return local(FALLBACK_UNREACHABLE);
  const verdict = reviewVerdict(sent, body);
  if (!verdict) return local(FALLBACK_UNUSABLE);
  saveLastPlanetReviewId(verdict.reviewId ?? '', options.store);
  return { ...verdict, deduplicated: asObject(body).deduplicated === true };
}

async function readReview(path: string, options: DetectiveOptions): Promise<PlanetReviewResponse> {
  if (!options.serviceUrl) {
    return { ok: false, reason: 'Aucun service de vérification configuré.' };
  }
  let url: string;
  try {
    url = serviceEndpoint(options.serviceUrl, path);
  } catch (error) {
    return { ok: false, reason: (error as Error).message };
  }
  let reply: ServiceReply;
  try {
    reply = await requestService(url, { method: 'GET' }, options);
  } catch {
    return { ok: false, reason: 'Service injoignable.' };
  }
  const { status, body } = reply;
  if (status === 404 && errorCode(body) === 'REVIEW_NOT_FOUND') return { ok: true, found: false };
  if (status === 404 || status === 405 || status === 501) {
    return { ok: false, reason: 'Service sans revues.', status };
  }
  if (status !== 200) {
    return { ok: false, reason: `Service indisponible (erreur ${status}).`, status };
  }
  const root = asObject(body);
  const snapshot = asObject(root.snapshot);
  const records = Array.isArray(snapshot.records) ? (snapshot.records as PlanetRecord[]) : null;
  if (!records || snapshot.ruleType !== PLANET_RULE_TYPE || !isWhitelisted(records)) {
    return { ok: false, reason: FALLBACK_UNUSABLE, status };
  }
  const verdict = reviewVerdict(whitelisted(records), body);
  if (!verdict) return { ok: false, reason: FALLBACK_UNUSABLE, status };
  return { ok: true, found: true, verdict, decisions: parseDecisions(root.decisions) };
}

/** Read a persisted planet review (`GET /api/v1/reviews/:reviewId`). */
export async function fetchPlanetReview(
  reviewId: string,
  options: DetectiveOptions = {},
): Promise<PlanetReviewResponse> {
  if (!REVIEW_ID_PATTERN.test(reviewId)) {
    return { ok: false, reason: 'Identifiant de revue invalide.' };
  }
  return readReview(`${REVIEWS_PATH}/${encodeURIComponent(reviewId)}`, options);
}

/** Read the latest planet review (`GET /api/v1/cases/case-planet-duplicates/reviews/latest`). */
export async function fetchLatestPlanetReview(
  options: DetectiveOptions = {},
): Promise<PlanetReviewResponse> {
  return readReview(`api/v1/cases/${encodeURIComponent(PLANET_CASE_ID)}/reviews/latest`, options);
}

/* ------------------------------ Decisions ------------------------------ */

type DecisionMeta = Pick<PlanetDecision, 'reviewId' | 'decisionId' | 'persisted'>;

const codePoints = (text: string): number => [...text].length;

/** A reason is mandatory to leave an anomaly flagged, optional to accept. */
function checkedReason(choice: PlanetDecision['choice'], reason: string | undefined): string {
  const text = (reason ?? '').normalize('NFC').trim();
  const length = codePoints(text);
  if (length > REASON_MAX || (length < REASON_MIN && (choice === 'flagged' || length > 0))) {
    throw new PlanetCheckError(
      `Le motif doit contenir entre ${REASON_MIN} et ${REASON_MAX} caractères.`,
    );
  }
  return text;
}

function checkedActor(author: string | undefined): string {
  const actor = (author ?? '').normalize('NFC').trim();
  if (codePoints(actor) > ACTOR_MAX) {
    throw new PlanetCheckError(`Le nom ne doit pas dépasser ${ACTOR_MAX} caractères.`);
  }
  return actor === '' ? DEFAULT_ACTOR : actor;
}

function writeDecision(decision: PlanetDecision, store?: DecisionStore): void {
  try {
    (store ?? localStorage).setItem(DECISION_STORAGE_KEY, JSON.stringify(decision));
  } catch {
    throw new PlanetCheckError('La décision n’a pas pu être enregistrée sur cet appareil.');
  }
}

function buildDecision(
  verdict: PlanetVerdict,
  choice: PlanetDecision['choice'],
  reason: string,
  author: string,
  now: number,
  meta: DecisionMeta = {},
): PlanetDecision {
  const reviewId = meta.reviewId ?? verdict.reviewId;
  return {
    choice,
    reason,
    author,
    decidedAt: now,
    comparison: verdict.comparison,
    proofHash: verdict.proofHash,
    source: verdict.source,
    ...(reviewId === undefined ? {} : { reviewId }),
    ...(meta.decisionId === undefined ? {} : { decisionId: meta.decisionId }),
    ...(meta.persisted === undefined ? {} : { persisted: meta.persisted }),
  };
}

/** Keep a decision on this device only. */
export function savePlanetDecision(
  verdict: PlanetVerdict,
  input: PlanetDecisionInput,
  store?: DecisionStore,
  now: number = Date.now(),
): PlanetDecision {
  const decision = buildDecision(
    verdict,
    input.choice,
    checkedReason(input.choice, input.reason),
    checkedActor(input.author),
    now,
    { persisted: 'local' },
  );
  writeDecision(decision, store);
  return decision;
}

export function loadPlanetDecision(store?: DecisionStore): PlanetDecision | null {
  try {
    const raw = (store ?? localStorage).getItem(DECISION_STORAGE_KEY);
    const value = raw ? (JSON.parse(raw) as Partial<PlanetDecision> | null) : null;
    if (
      !value ||
      (value.choice !== 'accepted' && value.choice !== 'flagged') ||
      typeof value.reason !== 'string' ||
      typeof value.author !== 'string' ||
      typeof value.decidedAt !== 'number' ||
      typeof value.proofHash !== 'string' ||
      (value.source !== 'service' && value.source !== 'local') ||
      typeof value.comparison?.initialValue !== 'number' ||
      typeof value.comparison.estimatedCorrectedValue !== 'number'
    ) {
      return null;
    }
    // Optional fields; malformed ones are dropped.
    const { reviewId, decisionId, persisted, ...rest } = value;
    return {
      ...(rest as Omit<PlanetDecision, 'reviewId' | 'decisionId' | 'persisted'>),
      ...(typeof reviewId === 'string' && REVIEW_ID_PATTERN.test(reviewId) ? { reviewId } : {}),
      ...(typeof decisionId === 'string' ? { decisionId } : {}),
      ...(persisted === 'service' || persisted === 'local' ? { persisted } : {}),
    };
  } catch {
    return null;
  }
}

/** Same normalization as the service uses for deduplication. */
function normalizeText(text: string): string {
  return text.normalize('NFC').replace(/\s+/gu, ' ').trim().toLowerCase();
}

const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const MASK_64 = 0xffffffffffffffffn;

/** FNV-1a 64-bit over the UTF-8 bytes, as 16 hex digits. */
function fnv1a64(text: string): string {
  let hash = FNV_OFFSET;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= BigInt(byte);
    hash = (hash * FNV_PRIME) & MASK_64;
  }
  return hash.toString(16).padStart(16, '0');
}

/**
 * Deterministic `Idempotency-Key` for a decision on a review: the same
 * visitor resubmitting the same decision gets the service's existing record.
 */
export function planetDecisionIdempotencyKey(
  reviewId: string,
  input: {
    readonly choice: PlanetDecision['choice'];
    readonly reason: string;
    readonly author?: string;
    readonly baseDecisionId?: string | null;
  },
): string {
  const payload = JSON.stringify([
    reviewId,
    input.baseDecisionId ?? 'initial',
    input.choice,
    normalizeText(input.reason),
    normalizeText(input.author ?? ''),
  ]);
  return `planets-${fnv1a64(payload)}-${fnv1a64(`${payload}#2`)}`;
}

/**
 * Record the visitor's decision: on the service review when the verdict has
 * one, always mirrored on this device. If the service cannot be reached, the
 * decision stays local and `fallbackReason` says so.
 */
export async function submitPlanetDecision(
  verdict: PlanetVerdict,
  input: PlanetDecisionInput,
  options: DetectiveOptions & { readonly now?: number } = {},
): Promise<PlanetDecision & { readonly fallbackReason?: string }> {
  const reason = checkedReason(input.choice, input.reason);
  const actor = checkedActor(input.author);
  const now = options.now ?? Date.now();
  const keepLocal = (
    fallbackReason?: string,
  ): PlanetDecision & { readonly fallbackReason?: string } => {
    const decision = buildDecision(verdict, input.choice, reason, actor, now, { persisted: 'local' });
    writeDecision(decision, options.store);
    return fallbackReason ? { ...decision, fallbackReason } : decision;
  };

  const { reviewId } = verdict;
  if (verdict.source !== 'service' || !reviewId || !options.serviceUrl) return keepLocal();

  const url = serviceEndpoint(
    options.serviceUrl,
    `${REVIEWS_PATH}/${encodeURIComponent(reviewId)}/decisions`,
  );
  const idempotencyKey = planetDecisionIdempotencyKey(reviewId, {
    choice: input.choice,
    reason,
    author: actor,
    baseDecisionId: input.baseDecisionId,
  });
  let reply: ServiceReply;
  try {
    reply = await requestService(
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({
          decision: input.choice,
          reason: reason === '' ? DEFAULT_ACCEPT_REASON : reason,
          actor,
        }),
      },
      options,
    );
  } catch {
    return keepLocal('Service injoignable : décision gardée sur cet appareil.');
  }

  const { status, body } = reply;
  if (status === 409) {
    throw new PlanetCheckError('Cette décision entre en conflit avec une décision déjà enregistrée.');
  }
  if (status === 400 || status === 413 || status === 415 || status === 422) {
    throw new PlanetCheckError(`Le service a refusé la décision (erreur ${status}).`);
  }
  if (status !== 200 && status !== 201) {
    return keepLocal(`Service indisponible (erreur ${status}) : décision gardée sur cet appareil.`);
  }
  const { decisionId } = asObject(asObject(body).decision);
  if (typeof decisionId !== 'string' || decisionId === '' || decisionId.length > 200) {
    return keepLocal('Réponse du service inutilisable : décision gardée sur cet appareil.');
  }
  const decision = buildDecision(verdict, input.choice, reason, actor, now, {
    reviewId,
    decisionId,
    persisted: 'service',
  });
  try {
    writeDecision(decision, options.store);
  } catch {
    // Already recorded by the service; the local mirror is a convenience.
  }
  return decision;
}
