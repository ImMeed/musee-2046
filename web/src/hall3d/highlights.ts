import { dedupeVotes } from '../defis/halloffame/ranking'
import type { Exhibit, Room, RoomId, Vote } from '../shared/types'

export const ROOM_SYMBOL: Record<RoomId, 'vial' | 'mirror' | 'slab' | 'globe' | 'lamp'> = {
  sante: 'vial',
  espace: 'mirror',
  numerique: 'slab',
  climat: 'globe',
  societe: 'lamp',
}

export function pickHighlights(
  rooms: readonly Room[],
  exhibits: readonly Exhibit[],
  votes: readonly Vote[],
): Partial<Record<RoomId, Exhibit>> {
  const { kept } = dedupeVotes(votes)
  const highlights: Partial<Record<RoomId, Exhibit>> = {}

  for (const room of rooms) {
    const inRoom = exhibits.filter((exhibit) => exhibit.room === room.id)
    if (inRoom.length === 0) continue

    const counts = new Map<string, number>()
    for (const vote of kept) counts.set(vote.exhibitId, (counts.get(vote.exhibitId) ?? 0) + 1)

    const ranked = inRoom
      .map((exhibit) => ({ exhibit, count: counts.get(exhibit.id) ?? 0 }))
      .sort((a, b) => b.count - a.count || a.exhibit.title.localeCompare(b.exhibit.title, 'fr'))

    if (ranked[0].count > 0) {
      highlights[room.id] = ranked[0].exhibit
      continue
    }

    const latestReal = [...inRoom].reverse().find((exhibit) => exhibit.kind === 'real')
    if (latestReal) highlights[room.id] = latestReal
  }

  return highlights
}
