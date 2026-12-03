import type { Exhibit, ExhibitDraft, Museum, MuseumState, RoomId } from './types'

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  if (!res.ok) throw new Error(`${init?.method ?? 'GET'} ${url} -> ${res.status}`)
  return (await res.json()) as T
}

export const getMuseum = () => request<Museum>('/api/exhibits')

export const getState = () => request<MuseumState>('/api/state')

export const postExhibit = (draft: ExhibitDraft) =>
  request<Exhibit>('/api/exhibits', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(draft),
  })

export const postLight = (roomId: RoomId) =>
  request<MuseumState>(`/api/rooms/${roomId}/light`, { method: 'POST' })
