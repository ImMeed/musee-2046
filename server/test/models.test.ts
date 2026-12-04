import seedJson from '../../web/public/data/exhibits.json'
import { expect, test } from 'vitest'
import { validateDraft, validateMuseum } from '../src/models.ts'

const draft = {
  title: 'Test',
  year: 2030,
  room: 'climat',
  kind: 'imagined',
  summary: 'Un résumé.',
  body: 'Un corps.',
  sources: [],
}

test('valid imagined draft with no sources', () => {
  expect(validateDraft(draft).ok).toBe(true)
})

test.each([2005, 2047, 2020.5])('year %s is rejected', (year) => {
  expect(validateDraft({ ...draft, year }).ok).toBe(false)
})

test('year bounds are inclusive', () => {
  expect(validateDraft({ ...draft, year: 2006 }).ok).toBe(true)
  expect(validateDraft({ ...draft, year: 2046 }).ok).toBe(true)
})

test('real exhibit needs a source', () => {
  expect(validateDraft({ ...draft, kind: 'real', year: 2020, sources: [] }).ok).toBe(false)
  const ok = validateDraft({ ...draft, kind: 'real', year: 2020, sources: ['https://example.org'] })
  expect(ok.ok).toBe(true)
})

test('rejects bad room, long title, non-url sources, non-objects', () => {
  expect(validateDraft({ ...draft, room: 'nope' }).ok).toBe(false)
  expect(validateDraft({ ...draft, title: 'x'.repeat(61) }).ok).toBe(false)
  expect(validateDraft({ ...draft, summary: '' }).ok).toBe(false)
  expect(validateDraft({ ...draft, sources: ['ftp://x'] }).ok).toBe(false)
  expect(validateDraft(null).ok).toBe(false)
  expect(validateDraft([]).ok).toBe(false)
})

test('the seed file is a valid museum', () => {
  const seed = seedJson
  const result = validateMuseum(seed)
  expect(result).toMatchObject({ ok: true })
  expect(seed.rooms.map((r) => r.id)).toEqual([
    'sante', 'espace', 'numerique', 'climat', 'societe',
  ])
  const ids = seed.exhibits.map((e) => e.id)
  expect(new Set(ids).size).toBe(ids.length)
  expect(seed.exhibits.length).toBeGreaterThanOrEqual(5)
})
