import { expect, test } from 'vitest'
import worker from '../src/index.ts'
import { fakeAssets, fakeEnv } from './fakes.ts'
import { renderHome } from '../src/terminal/render.ts'

const catalog = {
  rooms: [{ id: 'climat', title: 'Climat', theme: 'Restaurer notre planète.', order: 1 }],
  exhibits: [{
    id: 'eau-du-futur', title: 'Eau du futur', year: 2040, room: 'climat',
    kind: 'imagined', summary: 'Une invention qui rend l’eau potable.',
    body: 'Les villes récupèrent l’eau de pluie.\n\nChaque quartier y participe.', sources: [],
  }],
}

function envWithCatalog() {
  const assets = fakeAssets()
  const original = assets.fetch.bind(assets)
  assets.fetch = async (input: RequestInfo | URL) => {
    if (String(input instanceof Request ? input.url : input).endsWith('/data/exhibits.json')) {
      return Response.json(catalog)
    }
    return original(input)
  }
  return fakeEnv({ ASSETS: assets })
}

const call = (path: string, env = envWithCatalog(), headers = { 'user-agent': 'curl/8.0', accept: '*/*' }) =>
  worker.fetch(new Request(`https://musee.test${path}`, { headers }), env)

test('jury root is text with pitch and commands; browser keeps HTML', async () => {
  const response = await call('/')
  expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8')
  const body = await response.text()
  expect(body).toContain('MUSÉE 2046')
  expect(body).toContain('https://musee.test/salles')
  expect(body).not.toContain('<!doctype html>')
  const ansi = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g')
  for (const line of body.replace(ansi, '').split('\n')) expect(Array.from(line).length).toBeLessThanOrEqual(80)

  const browser = await call('/', envWithCatalog(), { 'user-agent': 'Mozilla/5.0', accept: 'text/html' })
  expect(await browser.text()).toContain('<!doctype html>')
})

test('rooms and exhibits render from the same catalog asset', async () => {
  for (const path of ['/salles', '/salle/climat', '/expo/eau-du-futur']) {
    const response = await call(path)
    expect(response.status).toBe(200)
    const ansi = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g')
    const body = (await response.text()).replace(ansi, '')
    expect(body).toContain(path === '/expo/eau-du-futur' ? 'EAU DU FUTUR' : path === '/salles' ? 'CLIMAT' : 'Eau du futur')
    for (const line of body.split('\n')) expect(Array.from(line).length).toBeLessThanOrEqual(80)
  }
})

test('unknown exhibit gives terminal error, not HTML', async () => {
  const response = await call('/expo/missing')
  expect(response.status).toBe(404)
  expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8')
})

test('production URL and artwork fit the 80-column jury display', () => {
  const ansi = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g')
  const lines = renderHome('https://musee-2046.quitaquota.workers.dev').replace(ansi, '').split('\n')
  for (const line of lines) expect(Array.from(line).length).toBeLessThanOrEqual(80)
  for (const line of lines.slice(0, 15).filter(Boolean)) expect(Array.from(line).length).toBe(72)
})
