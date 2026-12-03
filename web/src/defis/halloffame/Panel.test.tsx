import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { Exhibit, Vote } from '../../shared/types'

const museum = vi.hoisted(() => ({
  exhibits: [] as Exhibit[],
  votes: [] as Vote[],
  castVote: vi.fn(),
}))

vi.mock('../../shared/museum', () => ({ useMuseum: () => museum }))

import Panel from './Panel'

const exhibit = (id: string, title: string): Exhibit => ({
  id,
  title,
  year: 2030,
  room: 'sante',
  kind: 'imagined',
  summary: '',
  body: '',
  sources: [],
  addedBy: 'team',
})

beforeEach(() => {
  museum.castVote.mockReset()
  museum.exhibits = [exhibit('a', 'Alpha'), exhibit('b', 'Béta')]
  museum.votes = [
    { voteId: 'v1', exhibitId: 'b', peerId: 'p1', at: 1000 },
    { voteId: 'v2', exhibitId: 'b', peerId: 'p2', at: 2000 },
    { voteId: 'v3', exhibitId: 'a', peerId: 'p3', at: 3000 },
  ]
})

const rowsOf = (list: HTMLElement) => within(list).getAllByRole('listitem').map((li) => li.textContent)

describe('Panel', () => {
  test('ranks exhibits and lists the source votes with the counting rule', () => {
    render(<Panel onClose={() => {}} />)
    expect(rowsOf(screen.getByRole('list', { name: 'Classement' }))[0]).toContain('Béta')
    expect(screen.getByText(/un vote par visiteur et par pièce/i)).toBeTruthy()
    const table = within(screen.getByRole('region', { name: 'Votes sources' }))
    expect(table.getAllByRole('row')).toHaveLength(4)
    expect(table.getByText('v3')).toBeTruthy()
  })

  test('vote button casts a vote for that exhibit', () => {
    render(<Panel onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Voter pour Alpha' }))
    expect(museum.castVote).toHaveBeenCalledWith('a')
  })

  test('duplicate replay shows the ranking before and after', () => {
    render(<Panel onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Rejouer un doublon' }))
    const before = rowsOf(screen.getByRole('list', { name: 'Avant' }))
    const after = rowsOf(screen.getByRole('list', { name: 'Après' }))
    expect(before[0]).toContain('Béta')
    expect(before[1]).toMatch(/Alpha.*1 vote/)
    expect(after[0]).toMatch(/Alpha.*2 votes/)
    expect(after[1]).toMatch(/Béta.*2 votes/)
    expect(screen.getAllByText('(doublon)')).toHaveLength(1)
  })

  test('accepting the correction ignores the duplicate in the ranking', () => {
    render(<Panel onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Rejouer un doublon' }))
    const ranking = () => rowsOf(screen.getByRole('list', { name: 'Classement' }))
    expect(ranking()[0]).toMatch(/Alpha.*2 votes/)
    fireEvent.click(screen.getByRole('button', { name: 'Accepter la correction' }))
    expect(ranking()[0]).toMatch(/Béta.*2 votes/)
    expect(ranking()[1]).toMatch(/Alpha.*1 vote/)
  })

  test('leaving it flagged requires a reason, then keeps it visible', () => {
    render(<Panel onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Rejouer un doublon' }))
    fireEvent.click(screen.getByRole('button', { name: 'Laisser signalé' }))
    expect(screen.getByRole('alert').textContent).toMatch(/raison/i)
    expect(screen.queryByText(/Doublon laissé signalé/)).toBeNull()

    fireEvent.change(screen.getByLabelText(/Raison/), { target: { value: 'Pair suspect, à vérifier' } })
    fireEvent.click(screen.getByRole('button', { name: 'Laisser signalé' }))
    expect(screen.getByText('Pair suspect, à vérifier')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(rowsOf(screen.getByRole('list', { name: 'Classement' }))[0]).toMatch(/Alpha.*2 votes/)
  })

  test('replay is disabled without votes', () => {
    museum.votes = []
    render(<Panel onClose={() => {}} />)
    expect(screen.getByRole('button', { name: 'Rejouer un doublon' })).toHaveProperty('disabled', true)
  })
})
