import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { expect, test } from 'vitest'
import { defis } from '../defis/registry'
import { exhibits, mockApi, rooms } from '../test/fixtures'
import { MuseumProvider, useMuseum } from './museum'
import type { ExhibitDraft } from './types'

const wrapper = ({ children }: { children: ReactNode }) => <MuseumProvider>{children}</MuseumProvider>

const draft: ExhibitDraft = {
  title: 'Nouveau',
  year: 2030,
  room: 'sante',
  kind: 'imagined',
  summary: 's',
  body: 'b',
  sources: [],
}

test('loads rooms, exhibits and lit rooms', async () => {
  mockApi({ litRooms: ['sante'] })
  const { result } = renderHook(() => useMuseum(), { wrapper })
  await waitFor(() => expect(result.current.exhibits.length).toBe(exhibits.length))
  expect(result.current.rooms).toEqual(rooms)
  expect(result.current.litRooms).toEqual(['sante'])
})

test('addExhibit inserts the returned exhibit', async () => {
  mockApi()
  const { result } = renderHook(() => useMuseum(), { wrapper })
  await waitFor(() => expect(result.current.exhibits.length).toBe(exhibits.length))
  let created: Awaited<ReturnType<typeof result.current.addExhibit>> | undefined
  await act(async () => {
    created = await result.current.addExhibit(draft)
  })
  expect(created?.id).toBe('nouveau')
  expect(result.current.exhibits.some((e) => e.id === 'nouveau')).toBe(true)
})

test('a stale GET arriving after addExhibit does not remove the new exhibit', async () => {
  const fetchMock = mockApi()
  let release: () => void = () => {}
  const gate = new Promise<void>((resolve) => (release = resolve))
  const impl = fetchMock.getMockImplementation()!
  fetchMock.mockImplementation(async (input, init) => {
    if (String(input) === '/api/exhibits' && (init?.method ?? 'GET') === 'GET') await gate
    return impl(input, init)
  })
  const { result } = renderHook(() => useMuseum(), { wrapper })
  await act(async () => {
    await result.current.addExhibit(draft)
  })
  expect(result.current.exhibits.map((e) => e.id)).toEqual(['nouveau'])
  await act(async () => release())
  await waitFor(() => expect(result.current.exhibits.length).toBe(exhibits.length + 1))
  expect(result.current.exhibits.some((e) => e.id === 'nouveau')).toBe(true)
})

test('lightRoom updates litRooms', async () => {
  mockApi()
  const { result } = renderHook(() => useMuseum(), { wrapper })
  await act(async () => {
    await result.current.lightRoom('espace')
  })
  expect(result.current.litRooms).toEqual(['espace'])
})

test('castVote appends a local vote', async () => {
  mockApi()
  const { result } = renderHook(() => useMuseum(), { wrapper })
  act(() => result.current.castVote('vaccins'))
  expect(result.current.votes.length).toBe(1)
  expect(result.current.votes[0]).toMatchObject({ exhibitId: 'vaccins', peerId: 'local' })
  expect(result.current.peers).toEqual([])
})

test('markSeen survives a remount', async () => {
  mockApi()
  const first = renderHook(() => useMuseum(), { wrapper })
  act(() => first.result.current.markSeen('x'))
  expect(first.result.current.seen.has('x')).toBe(true)
  first.unmount()
  const second = renderHook(() => useMuseum(), { wrapper })
  expect(second.result.current.seen.has('x')).toBe(true)
})

test('défi registry has six unique ids', () => {
  expect(defis.length).toBe(6)
  expect(new Set(defis.map((d) => d.id)).size).toBe(6)
})
