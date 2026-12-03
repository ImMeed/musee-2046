import { describe, expect, test } from 'vitest'
import type { Vote } from '../../shared/types'
import { checkDuplicates, compareCodePoints, dedupeVotes, makeDuplicate, pickReplaySource, rankExhibits } from './ranking'

const exhibits = [
  { id: 'b', title: 'Béta' },
  { id: 'a', title: 'Alpha' },
  { id: 'c', title: 'Gamma' },
]

const vote = (voteId: string, exhibitId: string, peerId: string, at = 1): Vote => ({
  voteId,
  exhibitId,
  peerId,
  at,
})

describe('dedupeVotes', () => {
  test('keeps one vote per peer and exhibit, the earliest', () => {
    const votes = [vote('v2', 'a', 'p1', 20), vote('v1', 'a', 'p1', 10), vote('v3', 'a', 'p2', 30)]
    const { kept, duplicates } = dedupeVotes(votes)
    expect(kept.map((v) => v.voteId)).toEqual(['v1', 'v3'])
    expect(duplicates.map((v) => v.voteId)).toEqual(['v2'])
  })

  test('same peer on two exhibits is not a duplicate', () => {
    const votes = [vote('v1', 'a', 'p1'), vote('v2', 'b', 'p1')]
    expect(dedupeVotes(votes).duplicates).toEqual([])
  })

  test('keeps the first of equal timestamps', () => {
    const votes = [vote('v1', 'a', 'p1', 5), vote('v2', 'a', 'p1', 5)]
    expect(dedupeVotes(votes).kept.map((v) => v.voteId)).toEqual(['v1'])
  })

  test('breaks equal timestamps on voteId by code point, like the Data Detective engine', () => {
    // Engine order: `at` ascending, then voteId by Unicode code point ('v10' < 'v2', 'Z' < 'a' < 'é').
    const forward = [vote('v2', 'a', 'p1', 5), vote('v10', 'a', 'p1', 5)]
    expect(dedupeVotes(forward).kept.map((v) => v.voteId)).toEqual(['v10'])
    expect(dedupeVotes([...forward].reverse()).kept.map((v) => v.voteId)).toEqual(['v10'])
    const accents = [vote('é', 'a', 'p1', 5), vote('z', 'a', 'p1', 5), vote('Z', 'a', 'p1', 5)]
    expect(dedupeVotes(accents).kept.map((v) => v.voteId)).toEqual(['Z'])
    expect(dedupeVotes(accents).duplicates.map((v) => v.voteId)).toEqual(['é', 'z'])
  })

  test('an earlier timestamp still wins over a smaller voteId', () => {
    const votes = [vote('a', 'x', 'p1', 9), vote('b', 'x', 'p1', 3)]
    expect(dedupeVotes(votes).kept.map((v) => v.voteId)).toEqual(['b'])
  })

  test('peer ids containing separators do not collide', () => {
    const votes = [vote('v1', 'b:c', 'a', 1), vote('v2', 'c', 'a:b', 2)]
    expect(dedupeVotes(votes).duplicates).toEqual([])
  })
})

describe('rankExhibits', () => {
  test('orders by count, then by title on ties', () => {
    const votes = [vote('1', 'b', 'p1'), vote('2', 'a', 'p2'), vote('3', 'c', 'p3'), vote('4', 'c', 'p4')]
    const rows = rankExhibits(exhibits, votes)
    expect(rows.map((r) => [r.title, r.count, r.rank])).toEqual([
      ['Gamma', 2, 1],
      ['Alpha', 1, 2],
      ['Béta', 1, 2],
    ])
  })

  test('lists exhibits without votes and skips unknown exhibit ids', () => {
    const rows = rankExhibits(exhibits, [vote('1', 'ghost', 'p1')])
    expect(rows.map((r) => [r.title, r.count, r.rank])).toEqual([
      ['Alpha', 0, 1],
      ['Béta', 0, 1],
      ['Gamma', 0, 1],
    ])
  })

  test('uses competition ranking after a tie', () => {
    const votes = [vote('1', 'a', 'p1'), vote('2', 'b', 'p2')]
    expect(rankExhibits(exhibits, votes).map((r) => r.rank)).toEqual([1, 1, 3])
  })
})

describe('duplicate replay', () => {
  const votes = [vote('1', 'b', 'p1', 1), vote('2', 'b', 'p2', 2), vote('3', 'a', 'p3', 3)]

  test('picks a vote of the runner-up exhibit', () => {
    expect(pickReplaySource(exhibits, votes)?.voteId).toBe('3')
  })

  test('falls back to the last vote when only one exhibit has votes', () => {
    expect(pickReplaySource(exhibits, votes.slice(0, 2))?.voteId).toBe('2')
    expect(pickReplaySource(exhibits, [])).toBeUndefined()
  })

  test('copy keeps peer and exhibit and changes the voteId', () => {
    const copy = makeDuplicate(votes[2], '3-doublon-1')
    expect(copy).toEqual({ voteId: '3-doublon-1', exhibitId: 'a', peerId: 'p3', at: 3 })
    expect(dedupeVotes([...votes, copy]).duplicates).toEqual([copy])
  })
})

describe('compareCodePoints', () => {
  test('orders by Unicode code point, not by locale', () => {
    expect(['é', 'z', 'Z', 'a', 'v2', 'v10'].sort(compareCodePoints)).toEqual(['Z', 'a', 'v10', 'v2', 'z', 'é'])
    expect(compareCodePoints('abc', 'abc')).toBe(0)
    expect(compareCodePoints('ab', 'abc')).toBe(-1)
    expect(compareCodePoints('😀', 'z')).toBe(1)
  })
})

describe('checkDuplicates', () => {
  test('mirrors the rank_dedupe_votes figures: before with duplicates, after without', () => {
    const votes = [
      vote('v1', 'b', 'p1', 1),
      vote('v2', 'b', 'p2', 2),
      vote('v3', 'a', 'p3', 3),
      vote('v3-doublon-1', 'a', 'p3', 3),
      vote('ghost', 'zzz', 'p9', 4),
    ]
    const check = checkDuplicates(exhibits, votes)
    expect(check.faulty).toEqual([{ recordId: 'v3-doublon-1', duplicateOf: 'v3' }])
    expect(check.before.map((r) => [r.title, r.count, r.rank])).toEqual([
      ['Alpha', 2, 1],
      ['Béta', 2, 1],
      ['Gamma', 0, 3],
    ])
    expect(check.after.map((r) => [r.title, r.count, r.rank])).toEqual([
      ['Béta', 2, 1],
      ['Alpha', 1, 2],
      ['Gamma', 0, 3],
    ])
    expect(check.changed).toBe(true)
    expect([check.initialValue, check.correctedValue, check.delta, check.deltaPercent]).toEqual([4, 3, -1, -25])
  })

  test('no duplicate: unchanged ranking, zero delta, null percent without votes', () => {
    const clean = checkDuplicates(exhibits, [vote('v1', 'a', 'p1')])
    expect([clean.changed, clean.delta, clean.deltaPercent, clean.faulty]).toEqual([false, 0, 0, []])
    expect(checkDuplicates(exhibits, []).deltaPercent).toBeNull()
  })
})
