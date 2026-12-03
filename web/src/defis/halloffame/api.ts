/**
 * Client of the Data Detective microservice (défi BGH) for the Hall of Fame.
 *
 * The browser calls the service directly (CORS) with native `fetch`; the Cloudflare
 * Worker is never involved. Every call resolves (never rejects) to `{ ok: true, … }`
 * or to a failure the panel can fall back on:
 * - `disabled`: `VITE_DETECTIVE_URL` is empty, `fetch` is not called;
 * - `offline`: network error or no answer within the timeout;
 * - `http`: the service answered with an error status, or with an unexpected body.
 */
import type { Vote } from '../../shared/types'
import type { RankRow } from './ranking'

export const RANKING_CASE_ID = 'case-hof-ranking'
const RULE_TYPE = 'rank_dedupe_votes'
const DEFAULT_TIMEOUT_MS = 4000

export type DecisionKind = 'accepted' | 'flagged'

export interface ReviewItem {
  id: string
  title: string
}

export interface ReviewSnapshot {
  items: ReviewItem[]
  records: Vote[]
}

export interface FaultyVote {
  recordId: string
  duplicateOf: string
  reason: string
}

export interface RankingReviewResult {
  sourceDataPreserved: boolean
  rule: { ruleType: string; label: string; description: string }
  anomaly: { type: string; severity: string; summary: string; detectionRule: string; faultyRecords: FaultyVote[] }
  ranking: { before: RankRow[]; after: RankRow[]; changed: boolean }
  comparison: {
    initialValue: number
    estimatedCorrectedValue: number
    delta: number
    deltaPercent: number | null
    unit: string
    impactExplanation: string
  }
  reproducibility: { proofHash: string; sourceRevision: string; engineVersion: string }
}

export interface ReviewMeta {
  reviewId: string
  caseId: string
  ruleType: string
  proofHash: string
  createdAt: string
}

export interface ReviewDecision {
  decisionId: string
  decision: DecisionKind
  reason: string
  actor: string
  proofHash: string
  createdAt: string
  reviewId: string | null
}

export type DetectiveFailure =
  | { ok: false; reason: 'disabled' }
  | { ok: false; reason: 'offline'; message: string }
  | { ok: false; reason: 'http'; status: number; code: string; message: string }

export interface ReviewState {
  review: ReviewMeta
  result: RankingReviewResult
  latestDecision: ReviewDecision | null
  decisions: ReviewDecision[]
}

export type CreateReviewResponse = ({ ok: true; deduplicated: boolean } & ReviewState) | DetectiveFailure

export type LatestReview = ReviewState & { snapshot: ReviewSnapshot }

export type LatestReviewResponse = { ok: true; found: false } | ({ ok: true; found: true } & LatestReview) | DetectiveFailure

export type SubmitDecisionResponse =
  | { ok: true; deduplicated: boolean; decision: ReviewDecision; review: ReviewMeta; decisions: ReviewDecision[] }
  | DetectiveFailure

export interface RequestOptions {
  /** Overrides `VITE_DETECTIVE_URL` (tests, scripts). */
  baseUrl?: string
  /** Defaults to 4000 ms. */
  timeoutMs?: number
}

export interface DecisionInput {
  decision: DecisionKind
  reason: string
  actor?: string
  /** `decisionId` of the decision the visitor saw before choosing (`latestDecision?.decisionId`). */
  baseDecisionId?: string | null
}

/* ------------------------------- Config ------------------------------- */

function cleanBaseUrl(raw: string | undefined): string {
  return (raw ?? '').trim().replace(/\/+$/, '')
}

export function getDetectiveUrl(): string {
  return cleanBaseUrl(import.meta.env.VITE_DETECTIVE_URL)
}

export function isDetectiveEnabled(): boolean {
  return getDetectiveUrl() !== ''
}

/* --------------------------- Idempotency key --------------------------- */

/** Same normalisation as the service (`normalizeText`): NFC, collapsed spaces, trimmed, lower case. */
function normalizeText(text: string): string {
  return text.normalize('NFC').replace(/\s+/gu, ' ').trim().toLowerCase()
}

const FNV_OFFSET = 0xcbf29ce484222325n
const FNV_PRIME = 0x100000001b3n
const MASK_64 = 0xffffffffffffffffn

/** FNV-1a 64-bit over UTF-8 bytes: synchronous, pure JS, deterministic. */
function fnv1a64(text: string): string {
  let hash = FNV_OFFSET
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= BigInt(byte)
    hash = (hash * FNV_PRIME) & MASK_64
  }
  return hash.toString(16).padStart(16, '0')
}

/**
 * Deterministic `Idempotency-Key`: a double click sends the same key (the service replays
 * the first answer), while `accepted → flagged → accepted` gets a new key each time because
 * the decision it replaces (`baseDecisionId`) changed.
 */
export function decisionIdempotencyKey(reviewId: string, input: DecisionInput): string {
  const base = input.baseDecisionId ?? 'initial'
  const payload = JSON.stringify([reviewId, base, input.decision, normalizeText(input.reason), normalizeText(input.actor ?? '')])
  return `hof-${fnv1a64(payload)}-${fnv1a64(`${payload}#2`)}`
}

/* ----------------------------- Shape checks ---------------------------- */

class ShapeError extends Error {}

type Json = Record<string, unknown>

function fail(path: string): never {
  throw new ShapeError(`Réponse inattendue du microservice Data Detective (champ « ${path} »).`)
}

function obj(value: unknown, path: string): Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(path)
  return value as Json
}

function str(value: unknown, path: string): string {
  if (typeof value !== 'string') fail(path)
  return value
}

function num(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(path)
  return value
}

function bool(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') fail(path)
  return value
}

function list<T>(value: unknown, path: string, parse: (item: unknown, path: string) => T): T[] {
  if (!Array.isArray(value)) fail(path)
  return value.map((item, index) => parse(item, `${path}[${index}]`))
}

function nullable<T>(value: unknown, path: string, parse: (item: unknown, path: string) => T): T | null {
  return value === null || value === undefined ? null : parse(value, path)
}

function parseVote(value: unknown, path: string): Vote {
  const v = obj(value, path)
  return {
    voteId: str(v.voteId, `${path}.voteId`),
    exhibitId: str(v.exhibitId, `${path}.exhibitId`),
    peerId: str(v.peerId, `${path}.peerId`),
    at: num(v.at, `${path}.at`),
  }
}

function parseItem(value: unknown, path: string): ReviewItem {
  const v = obj(value, path)
  return { id: str(v.id, `${path}.id`), title: str(v.title, `${path}.title`) }
}

function parseRow(value: unknown, path: string): RankRow {
  const v = obj(value, path)
  return {
    exhibitId: str(v.exhibitId, `${path}.exhibitId`),
    title: str(v.title, `${path}.title`),
    count: num(v.count, `${path}.count`),
    rank: num(v.rank, `${path}.rank`),
  }
}

function parseFaulty(value: unknown, path: string): FaultyVote {
  const v = obj(value, path)
  return {
    recordId: str(v.recordId, `${path}.recordId`),
    duplicateOf: str(v.duplicateOf, `${path}.duplicateOf`),
    reason: str(v.reason, `${path}.reason`),
  }
}

function parseResult(value: unknown, path: string): RankingReviewResult {
  const v = obj(value, path)
  const rule = obj(v.rule, `${path}.rule`)
  const anomaly = obj(v.anomaly, `${path}.anomaly`)
  const ranking = obj(v.ranking, `${path}.ranking`)
  const comparison = obj(v.comparison, `${path}.comparison`)
  const proof = obj(v.reproducibility, `${path}.reproducibility`)
  return {
    sourceDataPreserved: bool(v.sourceDataPreserved, `${path}.sourceDataPreserved`),
    rule: {
      ruleType: str(rule.ruleType, `${path}.rule.ruleType`),
      label: str(rule.label, `${path}.rule.label`),
      description: str(rule.description, `${path}.rule.description`),
    },
    anomaly: {
      type: str(anomaly.type, `${path}.anomaly.type`),
      severity: str(anomaly.severity, `${path}.anomaly.severity`),
      summary: str(anomaly.summary, `${path}.anomaly.summary`),
      detectionRule: str(anomaly.detectionRule, `${path}.anomaly.detectionRule`),
      faultyRecords: list(anomaly.faultyRecords, `${path}.anomaly.faultyRecords`, parseFaulty),
    },
    ranking: {
      before: list(ranking.before, `${path}.ranking.before`, parseRow),
      after: list(ranking.after, `${path}.ranking.after`, parseRow),
      changed: bool(ranking.changed, `${path}.ranking.changed`),
    },
    comparison: {
      initialValue: num(comparison.initialValue, `${path}.comparison.initialValue`),
      estimatedCorrectedValue: num(comparison.estimatedCorrectedValue, `${path}.comparison.estimatedCorrectedValue`),
      delta: num(comparison.delta, `${path}.comparison.delta`),
      deltaPercent: nullable(comparison.deltaPercent, `${path}.comparison.deltaPercent`, num),
      unit: str(comparison.unit, `${path}.comparison.unit`),
      impactExplanation: str(comparison.impactExplanation, `${path}.comparison.impactExplanation`),
    },
    reproducibility: {
      proofHash: str(proof.proofHash, `${path}.reproducibility.proofHash`),
      sourceRevision: str(proof.sourceRevision, `${path}.reproducibility.sourceRevision`),
      engineVersion: str(proof.engineVersion, `${path}.reproducibility.engineVersion`),
    },
  }
}

function parseMeta(value: unknown, path: string): ReviewMeta {
  const v = obj(value, path)
  return {
    reviewId: str(v.reviewId, `${path}.reviewId`),
    caseId: str(v.caseId, `${path}.caseId`),
    ruleType: str(v.ruleType, `${path}.ruleType`),
    proofHash: str(v.proofHash, `${path}.proofHash`),
    createdAt: str(v.createdAt, `${path}.createdAt`),
  }
}

function parseDecision(value: unknown, path: string): ReviewDecision {
  const v = obj(value, path)
  const decision = v.decision
  if (decision !== 'accepted' && decision !== 'flagged') fail(`${path}.decision`)
  return {
    decisionId: str(v.decisionId, `${path}.decisionId`),
    decision,
    reason: str(v.reason, `${path}.reason`),
    actor: str(v.actor, `${path}.actor`),
    proofHash: str(v.proofHash, `${path}.proofHash`),
    createdAt: str(v.createdAt, `${path}.createdAt`),
    reviewId: nullable(v.reviewId, `${path}.reviewId`, str),
  }
}

function parseReviewState(body: Json): ReviewState {
  return {
    review: parseMeta(body.review, 'review'),
    result: parseResult(body.result, 'result'),
    latestDecision: nullable(body.latestDecision, 'latestDecision', parseDecision),
    decisions: list(body.decisions, 'decisions', parseDecision),
  }
}

/* -------------------------------- HTTP -------------------------------- */

type Raw = { ok: true; status: number; body: unknown } | DetectiveFailure

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

async function request(path: string, init: RequestInit, options: RequestOptions): Promise<Raw> {
  const base = options.baseUrl === undefined ? getDetectiveUrl() : cleanBaseUrl(options.baseUrl)
  if (!base) return { ok: false, reason: 'disabled' }
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS

  let response: Response
  try {
    response = await fetch(`${base}${path}`, { ...init, signal: AbortSignal.timeout(timeoutMs) })
  } catch (err) {
    // DOMException is not always an `Error` instance (jsdom, other realms): check the name only.
    const name = typeof err === 'object' && err !== null ? (err as { name?: unknown }).name : undefined
    const timedOut = name === 'TimeoutError' || name === 'AbortError'
    return {
      ok: false,
      reason: 'offline',
      message: timedOut
        ? `Le microservice Data Detective n’a pas répondu en ${timeoutMs / 1000} s.`
        : `Microservice Data Detective injoignable (${errorMessage(err)}).`,
    }
  }

  let body: unknown = null
  try {
    const text = await response.text()
    body = text ? JSON.parse(text) : null
  } catch {
    body = null
  }

  if (!response.ok) {
    const error = typeof body === 'object' && body !== null ? (body as Json).error : undefined
    const details = typeof error === 'object' && error !== null ? (error as Json) : {}
    return {
      ok: false,
      reason: 'http',
      status: response.status,
      code: typeof details.code === 'string' ? details.code : `HTTP_${response.status}`,
      message: typeof details.message === 'string' ? details.message : `Erreur HTTP ${response.status}.`,
    }
  }
  return { ok: true, status: response.status, body }
}

function invalidBody(status: number, err: unknown): DetectiveFailure {
  const message = err instanceof ShapeError ? err.message : `Réponse illisible du microservice Data Detective (${errorMessage(err)}).`
  return { ok: false, reason: 'http', status, code: 'INVALID_RESPONSE', message }
}

const JSON_HEADERS = { 'Content-Type': 'application/json', Accept: 'application/json' }

/* ------------------------------ Endpoints ------------------------------ */

/**
 * Sends a frozen snapshot of the ranking (exhibits + votes) for a duplicate check.
 * `result.ranking.before` = initial ranking (duplicates counted), `after` = corrected ranking.
 */
export async function createRankingReview(
  items: readonly ReviewItem[],
  votes: readonly Vote[],
  options: RequestOptions = {},
): Promise<CreateReviewResponse> {
  // Unknown fields are rejected with 422 by the engine: copy exactly the allowed keys.
  const body = {
    caseId: RANKING_CASE_ID,
    ruleType: RULE_TYPE,
    items: items.map(({ id, title }) => ({ id, title })),
    records: votes.map(({ voteId, exhibitId, peerId, at }) => ({ voteId, exhibitId, peerId, at })),
    config: { unit: 'votes' },
  }
  const raw = await request('/api/v1/reviews', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body) }, options)
  if (!raw.ok) return raw
  try {
    const parsed = obj(raw.body, 'body')
    return { ok: true, deduplicated: bool(parsed.deduplicated, 'deduplicated'), ...parseReviewState(parsed) }
  } catch (err) {
    return invalidBody(raw.status, err)
  }
}

/** Latest recorded review of the Hall of Fame; `found: false` when none was recorded yet. */
export async function fetchLatestRankingReview(options: RequestOptions = {}): Promise<LatestReviewResponse> {
  const raw = await request(
    `/api/v1/cases/${encodeURIComponent(RANKING_CASE_ID)}/reviews/latest`,
    { method: 'GET', headers: { Accept: 'application/json' } },
    options,
  )
  if (!raw.ok) {
    if (raw.reason === 'http' && raw.status === 404 && raw.code === 'REVIEW_NOT_FOUND') return { ok: true, found: false }
    return raw
  }
  try {
    const parsed = obj(raw.body, 'body')
    const snapshot = obj(parsed.snapshot, 'snapshot')
    return {
      ok: true,
      found: true,
      ...parseReviewState(parsed),
      snapshot: { items: list(snapshot.items, 'snapshot.items', parseItem), records: list(snapshot.records, 'snapshot.records', parseVote) },
    }
  } catch (err) {
    return invalidBody(raw.status, err)
  }
}

/** Records "accept the correction" or "leave it flagged" with its mandatory reason. */
export async function submitReviewDecision(
  reviewId: string,
  input: DecisionInput,
  options: RequestOptions = {},
): Promise<SubmitDecisionResponse> {
  const body: { decision: DecisionKind; reason: string; actor?: string } = { decision: input.decision, reason: input.reason }
  if (input.actor !== undefined && input.actor.trim() !== '') body.actor = input.actor
  const raw = await request(
    `/api/v1/reviews/${encodeURIComponent(reviewId)}/decisions`,
    {
      method: 'POST',
      headers: { ...JSON_HEADERS, 'Idempotency-Key': decisionIdempotencyKey(reviewId, input) },
      body: JSON.stringify(body),
    },
    options,
  )
  if (!raw.ok) return raw
  try {
    const parsed = obj(raw.body, 'body')
    return {
      ok: true,
      deduplicated: bool(parsed.deduplicated, 'deduplicated'),
      decision: parseDecision(parsed.decision, 'decision'),
      review: parseMeta(parsed.review, 'review'),
      decisions: list(parsed.decisions, 'decisions', parseDecision),
    }
  } catch (err) {
    return invalidBody(raw.status, err)
  }
}
