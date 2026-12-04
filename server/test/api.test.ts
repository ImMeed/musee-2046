import { expect, test } from 'vitest'
import worker from '../src/index.ts'
import seed from '../../web/public/data/exhibits.json'
import { fakeEnv } from './fakes.ts'

const draft = {
  title: 'Vaccins ARNm',
  year: 2030,
  room: 'sante',
  kind: 'imagined',
  summary: 'Résumé.',
  body: 'Corps.',
  sources: [],
}

const call = (env: Env, path: string, init?: RequestInit) =>
  worker.fetch(new Request(`https://musee.test${path}`, init), env)
const post = (env: Env, path: string, body: unknown) =>
  call(env, path, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) })

test('lists rooms and exhibits', async () => {
  const res = await call(fakeEnv(), '/api/exhibits')
  const data = (await res.json()) as { rooms: unknown[]; exhibits: unknown[] }
  expect(res.status).toBe(200)
  expect(data.rooms).toHaveLength(5)
  expect(data.exhibits).toHaveLength(seed.exhibits.length)
})

test('added exhibits get slug ids with collision suffixes', async () => {
  const env = fakeEnv()
  const first = (await (await post(env, '/api/exhibits', draft)).json()) as { id: string; addedBy: string }
  expect(first).toMatchObject({ id: 'vaccins-arnm', addedBy: 'docagent' })
  const second = (await (await post(env, '/api/exhibits', draft)).json()) as { id: string }
  expect(second.id).toBe('vaccins-arnm-2')
  const list = (await (await call(env, '/api/exhibits')).json()) as { exhibits: unknown[] }
  expect(list.exhibits).toHaveLength(seed.exhibits.length + 2)
})

test('slug strips accents and punctuation', async () => {
  const res = await post(fakeEnv(), '/api/exhibits', { ...draft, title: "L'été à Zürich !" })
  expect(((await res.json()) as { id: string }).id).toBe('l-ete-a-zurich')
})

test('a title colliding with a seed id gets -2', async () => {
  const res = await post(fakeEnv(), '/api/exhibits', { ...draft, title: 'Accord de Paris' })
  expect(((await res.json()) as { id: string }).id).toBe('accord-de-paris-2')
})

test('invalid drafts get 422', async () => {
  const env = fakeEnv()
  const bad = await post(env, '/api/exhibits', { ...draft, year: 1999 })
  expect(bad.status).toBe(422)
  expect(((await bad.json()) as { errors: string[] }).errors.length).toBeGreaterThan(0)
  expect((await post(env, '/api/exhibits', '{not json')).status).toBe(422)
})

test('lighting a room is idempotent and shared through state', async () => {
  const env = fakeEnv()
  expect(await (await call(env, '/api/state')).json()).toEqual({ litRooms: [] })
  const first = await post(env, '/api/rooms/espace/light', '')
  expect(await first.json()).toEqual({ litRooms: ['espace'] })
  const again = await post(env, '/api/rooms/espace/light', '')
  expect(await again.json()).toEqual({ litRooms: ['espace'] })
  expect(await (await call(env, '/api/state')).json()).toEqual({ litRooms: ['espace'] })
})

test('unknown room is 404', async () => {
  expect((await post(fakeEnv(), '/api/rooms/nope/light', '')).status).toBe(404)
})

test('unknown api path is a JSON 404, not the web app', async () => {
  const res = await worker.fetch(new Request('https://musee.test/api/nope'), fakeEnv())
  expect(res.status).toBe(404)
  expect(res.headers.get('content-type')).toMatch(/application\/json/)
})
