import { expect, test } from 'vitest'
import worker from '../src/index.ts'
import { fakeAssets, fakeEnv } from './fakes.ts'
import { NUMERALS, renderHome } from '../src/terminal/render.ts'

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

const PROD = 'https://musee-2046.quitaquota.workers.dev'
const strip = (value: string) => value.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '')

test('production URL and artwork fit the 80-column jury display', () => {
  const lines = strip(renderHome(PROD)).split('\n')
  for (const line of lines) expect(Array.from(line).length).toBeLessThanOrEqual(79)
  // The ticket is one closed shape: every row has the same width and edges.
  const ticket = lines.slice(0, lines.findIndex((line) => line.startsWith('╰')) + 1)
  expect(ticket.length).toBeGreaterThan(10)
  for (const row of ticket) {
    expect(Array.from(row).length).toBe(79)
    expect(row).toMatch(/^[╭│╰].*[╮│╯]$/u)
  }
  // A static capture shows the whole welcome, commands included.
  expect(lines.length).toBeLessThanOrEqual(32)
})

test('root keeps the jury requirements: name, three-line pitch, commands, no HTML', () => {
  const raw = renderHome(PROD)
  const body = strip(raw)
  expect(body).toContain('MUSÉE 2046')
  const pitch = body.split('\n\n')[1].split('\n')
  expect(pitch).toHaveLength(3)
  expect(pitch.join(' ')).toMatch(/2026.*2046/)
  for (const path of ['/salles', '/salle/climat', '/expo/ID', '/api/rooms/climat/light']) {
    expect(body).toContain(`${PROD}${path}`)
  }
  expect(body).toContain(`curl -X POST ${PROD}/api/rooms/climat/light`)
  expect(body).not.toMatch(/<\/?[a-z!]/i)
  // Every escape sequence is closed on its own line, so colour never bleeds.
  for (const line of raw.split('\n')) {
    const codes = line.match(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g')) ?? []
    if (codes.length) expect(codes.at(-1)).toBe(`${String.fromCharCode(27)}[0m`)
  }
})

test('the ticket numerals keep a readable 20 and a fading 46', () => {
  expect(NUMERALS).toHaveLength(6)
  const left = NUMERALS.map((row) => Array.from(row).slice(0, 19).join('')).join('')
  const right = NUMERALS.map((row) => Array.from(row).slice(22).join('')).join('')
  expect(left).not.toMatch(/[░▒▓·]/u)
  expect(right).toMatch(/░/u)
})
