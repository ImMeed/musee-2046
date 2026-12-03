import type { Exhibit, Vote } from '../../shared/types'

export interface RankRow {
  exhibitId: string
  title: string
  count: number
  rank: number
}

export interface DedupeResult {
  kept: Vote[]
  duplicates: Vote[]
}

/** A vote excluded by the rule, and the earlier vote it repeats. */
export interface DuplicatePair {
  recordId: string
  duplicateOf: string
}

/** Same figures as the Data Detective `rank_dedupe_votes` rule, computed in the browser. */
export interface LocalCheck {
  before: RankRow[]
  after: RankRow[]
  changed: boolean
  faulty: DuplicatePair[]
  initialValue: number
  correctedValue: number
  delta: number
  deltaPercent: number | null
}

type TitledExhibit = Pick<Exhibit, 'id' | 'title'>

const voteKey = (vote: Vote) => JSON.stringify([vote.peerId, vote.exhibitId])

/**
 * Compares strings by Unicode code point, independent of the locale.
 * Same order as `compareCodePoints` in the Data Detective engine (`packages/engine/src/ranking.js`).
 */
export function compareCodePoints(a: string, b: string): number {
  if (a === b) return 0
  const left = a[Symbol.iterator]()
  const right = b[Symbol.iterator]()
  for (;;) {
    const l = left.next()
    const r = right.next()
    if (l.done) return r.done ? 0 : -1
    if (r.done) return 1
    const diff = (l.value.codePointAt(0) ?? 0) - (r.value.codePointAt(0) ?? 0)
    if (diff !== 0) return diff < 0 ? -1 : 1
  }
}

/** True when `vote` comes before `other`: earlier `at`, then smaller `voteId` (engine order). */
function isEarlier(vote: Vote, other: Vote): boolean {
  return vote.at < other.at || (vote.at === other.at && compareCodePoints(vote.voteId, other.voteId) < 0)
}

/** Index of the vote kept for each (peerId, exhibitId) pair. */
function winnersByKey(votes: readonly Vote[]): Map<string, number> {
  const winners = new Map<string, number>()
  votes.forEach((vote, index) => {
    const key = voteKey(vote)
    const current = winners.get(key)
    if (current === undefined || isEarlier(vote, votes[current])) winners.set(key, index)
  })
  return winners
}

export function dedupeVotes(votes: readonly Vote[]): DedupeResult {
  const winnerIndexes = new Set(winnersByKey(votes).values())
  const kept: Vote[] = []
  const duplicates: Vote[] = []
  votes.forEach((vote, index) => (winnerIndexes.has(index) ? kept : duplicates).push(vote))
  return { kept, duplicates }
}

export function rankExhibits(exhibits: readonly TitledExhibit[], votes: readonly Vote[]): RankRow[] {
  const counts = new Map<string, number>(exhibits.map((exhibit) => [exhibit.id, 0]))
  for (const vote of votes) {
    const count = counts.get(vote.exhibitId)
    if (count !== undefined) counts.set(vote.exhibitId, count + 1)
  }
  const sorted = exhibits
    .map((exhibit) => ({ exhibitId: exhibit.id, title: exhibit.title, count: counts.get(exhibit.id) ?? 0 }))
    .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title, 'fr'))
  const rows: RankRow[] = []
  sorted.forEach((row, index) => {
    const tied = index > 0 && sorted[index - 1].count === row.count
    rows.push({ ...row, rank: tied ? rows[index - 1].rank : index + 1 })
  })
  return rows
}

/**
 * Offline twin of the Data Detective check: votes on unknown exhibits are ignored,
 * `before` counts every vote (duplicates included), `after` counts one vote per visitor and exhibit.
 */
export function checkDuplicates(exhibits: readonly TitledExhibit[], votes: readonly Vote[]): LocalCheck {
  const known = new Set(exhibits.map((exhibit) => exhibit.id))
  const valid = votes.filter((vote) => known.has(vote.exhibitId))
  const winners = winnersByKey(valid)
  const kept: Vote[] = []
  const faulty: DuplicatePair[] = []
  valid.forEach((vote, index) => {
    const winner = winners.get(voteKey(vote))
    if (winner === index || winner === undefined) kept.push(vote)
    else faulty.push({ recordId: vote.voteId, duplicateOf: valid[winner].voteId })
  })
  faulty.sort((a, b) => compareCodePoints(a.recordId, b.recordId))
  const before = rankExhibits(exhibits, valid)
  const after = rankExhibits(exhibits, kept)
  const beforeById = new Map(before.map((row) => [row.exhibitId, row]))
  const changed = after.some((row) => {
    const previous = beforeById.get(row.exhibitId)
    return !previous || previous.count !== row.count || previous.rank !== row.rank
  })
  const initialValue = valid.length
  const correctedValue = kept.length
  const delta = correctedValue - initialValue
  const deltaPercent = initialValue === 0 ? null : Math.round((delta / initialValue) * 10000) / 100 || 0
  return { before, after, changed, faulty, initialValue, correctedValue, delta, deltaPercent }
}

export function pickReplaySource(exhibits: readonly TitledExhibit[], votes: readonly Vote[]): Vote | undefined {
  const { kept } = dedupeVotes(votes)
  const runnerUp = rankExhibits(exhibits, kept).filter((row) => row.count > 0)[1]
  const fromRunnerUp = runnerUp && kept.find((vote) => vote.exhibitId === runnerUp.exhibitId)
  return fromRunnerUp ?? kept[kept.length - 1]
}

export function makeDuplicate(source: Vote, voteId: string): Vote {
  return { ...source, voteId }
}
