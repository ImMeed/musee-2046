import { describe, expect, test } from 'vitest'
import type { Exhibit, Room, RoomId, Vote } from '../shared/types'
import { ROOM_IDS } from '../shared/types'
import { pickHighlights } from './highlights'

const rooms: Room[] = ROOM_IDS.map((id, order) => ({ id, title: id, theme: id, order }))

const exhibit = (id: string, room: RoomId, overrides: Partial<Exhibit> = {}): Exhibit => ({
  id,
  title: id,
  year: 2000,
  room,
  kind: 'real',
  summary: '',
  body: '',
  sources: [],
  addedBy: 'team',
  ...overrides,
})

const vote = (voteId: string, exhibitId: string, peerId: string, at = 1): Vote => ({
  voteId,
  exhibitId,
  peerId,
  at,
})

describe('pickHighlights', () => {
  test('the most-voted exhibit of a room wins', () => {
    const exhibits = [exhibit('a', 'espace'), exhibit('b', 'espace')]
    const votes = [vote('v1', 'a', 'p1'), vote('v2', 'b', 'p2'), vote('v3', 'b', 'p3')]
    expect(pickHighlights(rooms, exhibits, votes).espace?.id).toBe('b')
  })

  test('a peer voting twice for the same exhibit counts once', () => {
    const exhibits = [exhibit('a', 'espace'), exhibit('b', 'espace')]
    const votes = [vote('v1', 'a', 'p1', 1), vote('v2', 'a', 'p1', 2), vote('v3', 'b', 'p2', 3), vote('v4', 'b', 'p3', 4)]
    expect(pickHighlights(rooms, exhibits, votes).espace?.id).toBe('b')
  })

  test('without votes the most recent real exhibit wins', () => {
    const exhibits = [exhibit('old', 'sante'), exhibit('new', 'sante')]
    expect(pickHighlights(rooms, exhibits, []).sante?.id).toBe('new')
  })

  test('without votes an imagined exhibit is never the fallback', () => {
    const exhibits = [exhibit('real', 'climat'), exhibit('fiction', 'climat', { kind: 'imagined' })]
    expect(pickHighlights(rooms, exhibits, []).climat?.id).toBe('real')
  })

  test('a tie on votes goes to the French title order', () => {
    const exhibits = [exhibit('z', 'numerique', { title: 'Zèbre' }), exhibit('e', 'numerique', { title: 'Éclair' })]
    const votes = [vote('v1', 'z', 'p1'), vote('v2', 'e', 'p2')]
    expect(pickHighlights(rooms, exhibits, votes).numerique?.id).toBe('e')
  })

  test('votes for unknown exhibit ids are ignored', () => {
    const exhibits = [exhibit('real', 'societe')]
    const votes = [vote('v1', 'ghost', 'p1'), vote('v2', 'ghost', 'p2'), vote('v3', 'ghost', 'p3')]
    expect(pickHighlights(rooms, exhibits, votes).societe?.id).toBe('real')
  })

  test('a room with zero exhibits is absent from the result', () => {
    const exhibits = [exhibit('a', 'sante')]
    const result = pickHighlights(rooms, exhibits, [])
    expect(result).not.toHaveProperty('climat')
    expect(Object.keys(result)).toEqual(['sante'])
  })

  test('an exhibit appended after the seed is picked when it is the most recent real', () => {
    const seed = [exhibit('seed', 'numerique', { title: 'Seed' })]
    const appended = exhibit('docagent-1', 'numerique', { title: 'Ajout', addedBy: 'docagent' })
    expect(pickHighlights(rooms, [...seed, appended], []).numerique?.id).toBe('docagent-1')
  })
})
