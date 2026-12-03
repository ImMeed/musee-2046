import { expect, test } from 'vitest'
import worker from '../src/index.ts'
import { fakeAssets, fakeEnv } from './fakes.ts'

const call = (path: string, env = fakeEnv()) =>
  worker.fetch(new Request(`https://musee.test${path}`), env)

test('health', async () => {
  const res = await call('/api/health')
  expect(await res.json()).toEqual({ ok: true })
})

test('other paths are served by the static assets', async () => {
  const assets = fakeAssets()
  const res = await call('/salle/espace', fakeEnv({ ASSETS: assets }))
  expect(res.status).toBe(200)
  expect(await res.text()).toMatch(/^<!doctype html/)
  expect(assets.urls).toEqual(['https://musee.test/salle/espace'])
})
