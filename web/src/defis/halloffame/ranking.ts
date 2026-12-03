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

type TitledExhibit = Pick<Exhibit, 'id' | 'title'>

const voteKey = (vote: Vote) => JSON.stringify([vote.peerId, vote.exhibitId])

export function dedupeVotes(votes: readonly Vote[]): DedupeResult {
  const winners = new Map<string, number>()
  votes.forEach((vote, index) => {
    const key = voteKey(vote)
    const current = winners.get(key)
    if (current === undefined || vote.at < votes[current].at) winners.set(key, index)
  })
  const winnerIndexes = new Set(winners.values())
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

export function pickReplaySource(exhibits: readonly TitledExhibit[], votes: readonly Vote[]): Vote | undefined {
  const { kept } = dedupeVotes(votes)
  const runnerUp = rankExhibits(exhibits, kept).filter((row) => row.count > 0)[1]
  const fromRunnerUp = runnerUp && kept.find((vote) => vote.exhibitId === runnerUp.exhibitId)
  return fromRunnerUp ?? kept[kept.length - 1]
}

export function makeDuplicate(source: Vote, voteId: string): Vote {
  return { ...source, voteId }
}
