import { ROOM_IDS } from '../../web/src/shared/types.ts'
import type { Exhibit, ExhibitDraft, Museum, Room } from '../../web/src/shared/types.ts'

export type Validation<T> = { ok: true; value: T } | { ok: false; errors: string[] }

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const isHttpUrl = (v: unknown): boolean => typeof v === 'string' && /^https?:\/\/\S+$/.test(v)

const nonEmpty = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= max

function draftErrors(input: Record<string, unknown>): string[] {
  const errors: string[] = []
  if (!nonEmpty(input.title, 60)) errors.push('title: required, 1-60 characters')
  if (!nonEmpty(input.summary, 280)) errors.push('summary: required, 1-280 characters')
  if (typeof input.body !== 'string') errors.push('body: must be a string')
  const { year } = input
  if (typeof year !== 'number' || !Number.isInteger(year) || year < 2006 || year > 2046) {
    errors.push('year: integer between 2006 and 2046')
  }
  if (!(ROOM_IDS as readonly unknown[]).includes(input.room)) {
    errors.push(`room: one of ${ROOM_IDS.join(', ')}`)
  }
  if (input.kind !== 'real' && input.kind !== 'imagined') errors.push('kind: real or imagined')
  const { sources } = input
  if (!Array.isArray(sources) || !sources.every(isHttpUrl)) {
    errors.push('sources: array of http(s) URLs')
  } else if (input.kind === 'real' && sources.length === 0) {
    errors.push('sources: at least one source for a real exhibit')
  }
  for (const key of ['image', 'model'] as const) {
    if (input[key] !== undefined && typeof input[key] !== 'string') {
      errors.push(`${key}: must be a string`)
    }
  }
  return errors
}

function toDraft(input: Record<string, unknown>): ExhibitDraft {
  const draft: ExhibitDraft = {
    title: input.title as string,
    year: input.year as number,
    room: input.room as ExhibitDraft['room'],
    kind: input.kind as ExhibitDraft['kind'],
    summary: input.summary as string,
    body: input.body as string,
    sources: input.sources as string[],
  }
  if (typeof input.image === 'string') draft.image = input.image
  if (typeof input.model === 'string') draft.model = input.model
  return draft
}

export function validateDraft(
  input: unknown,
): { ok: true; draft: ExhibitDraft } | { ok: false; errors: string[] } {
  if (!isRecord(input)) return { ok: false, errors: ['body: expected a JSON object'] }
  const errors = draftErrors(input)
  return errors.length > 0 ? { ok: false, errors } : { ok: true, draft: toDraft(input) }
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

function exhibitErrors(input: unknown, index: number): string[] {
  const at = `exhibits[${index}]`
  if (!isRecord(input)) return [`${at}: expected an object`]
  const errors = draftErrors(input).map((e) => `${at}.${e}`)
  if (typeof input.id !== 'string' || !SLUG.test(input.id)) errors.push(`${at}.id: kebab-case slug`)
  if (input.addedBy !== 'team' && input.addedBy !== 'docagent') {
    errors.push(`${at}.addedBy: team or docagent`)
  }
  return errors
}

function roomErrors(input: unknown, index: number): string[] {
  const at = `rooms[${index}]`
  if (!isRecord(input)) return [`${at}: expected an object`]
  const errors: string[] = []
  if (!(ROOM_IDS as readonly unknown[]).includes(input.id)) errors.push(`${at}.id: unknown room`)
  if (!nonEmpty(input.title, 80)) errors.push(`${at}.title: required`)
  if (!nonEmpty(input.theme, 200)) errors.push(`${at}.theme: required`)
  if (typeof input.order !== 'number' || !Number.isInteger(input.order)) {
    errors.push(`${at}.order: integer`)
  }
  return errors
}

export function validateMuseum(
  input: unknown,
): { ok: true; museum: Museum } | { ok: false; errors: string[] } {
  if (!isRecord(input) || !Array.isArray(input.rooms) || !Array.isArray(input.exhibits)) {
    return { ok: false, errors: ['museum: expected { rooms: [], exhibits: [] }'] }
  }
  const errors = [
    ...input.rooms.flatMap(roomErrors),
    ...input.exhibits.flatMap(exhibitErrors),
  ]
  const ids = (input.exhibits as Exhibit[]).map((e) => e?.id)
  if (new Set(ids).size !== ids.length) errors.push('exhibits: duplicate ids')
  return errors.length > 0
    ? { ok: false, errors }
    : { ok: true, museum: { rooms: input.rooms as Room[], exhibits: input.exhibits as Exhibit[] } }
}
