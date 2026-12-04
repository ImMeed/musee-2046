import { expect, test } from 'vitest'
import worker from '../src/index.ts'
import { Store } from '../src/store.ts'
import { isTerminalClient, render } from '../src/terminal/render.ts'
import type { Museum } from '../../web/src/shared/types.ts'
import seed from '../../web/public/data/exhibits.json'
import { DictKV, fakeAssets, fakeEnv } from './fakes.ts'

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36'
// eslint-disable-next-line no-control-regex
const stripAnsi = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, '')

const get = (path: string, headers: Record<string, string>) =>
  worker.fetch(new Request(`https://musee.test${path}`, { headers }), fakeEnv())

test('terminal client detection', () => {
  expect(isTerminalClient('curl/8.5.0', '*/*')).toBe(true)
  expect(isTerminalClient('Wget/1.21', null)).toBe(true)
  expect(isTerminalClient('HTTPie/3.2', '*/*')).toBe(true)
  expect(isTerminalClient('CURL/8.0', '*/*')).toBe(true)
  expect(isTerminalClient(CHROME, '*/*')).toBe(false)
  expect(isTerminalClient(null, '*/*')).toBe(false)
})

test('curl root is a plain text pitch within 80 columns', async () => {
  const res = await get('/', { 'user-agent': 'curl/8.5.0', accept: '*/*' })
  expect(res.status).toBe(200)
  expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8')
  const body = await res.text()
  const text = stripAnsi(body)
  expect(text).toContain('Musée 2046'.toUpperCase())
  expect(text).toContain('https://musee.test/api/rooms/')
  expect(text).not.toContain('<')
  for (const line of text.split('\n')) expect([...line].length).toBeLessThanOrEqual(80)
})

test('a browser gets the static page', async () => {
  const res = await get('/', { 'user-agent': CHROME, accept: '*/*' })
  expect(res.headers.get('content-type')).toBe('text/html')
  expect(await res.text()).toMatch(/^<!doctype html/)
})

test('unknown path from curl is a text 404', async () => {
  const res = await get('/salle/nope', { 'user-agent': 'curl/8.5.0' })
  expect(res.status).toBe(404)
  expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8')
  const body = await res.text()
  expect(body).toContain('Souvenir introuvable')
  expect(body).not.toContain('<')
})

const museum = seed as Museum
const ORIGIN = 'https://musee.test'
const newStore = () => new Store(new DictKV(), museum)

async function screen(path: string, store = newStore()) {
  const page = await render(path, store, ORIGIN)
  if (!page) throw new Error(`no screen for ${path}`)
  return { status: page.status, raw: page.body, text: stripAnsi(page.body) }
}

function expectPlainScreen(text: string) {
  expect(text).not.toContain('<')
  for (const line of text.split('\n')) expect([...line].length).toBeLessThanOrEqual(80)
}

const sorted = (room: string) =>
  museum.exhibits.filter((e) => e.room === room).sort((a, b) => a.year - b.year || a.title.localeCompare(b.title))

test('root is the ticket, lists the rooms and the commands and no longer says bientôt', async () => {
  const { status, text, raw } = await screen('/')
  expect(status).toBe(200)
  expect(text).not.toContain('bientôt')
  expect(text).toContain('BILLET N° 2046')
  expect(text.split('\n')[0]).toMatch(/^╭─+┬─+╮$/)
  expect(text).toContain(`curl -sL ${ORIGIN}/salles`)
  expect(text).toContain(`curl -sL ${ORIGIN}/salle/climat`)
  expect(text).toContain(`curl -X POST ${ORIGIN}/api/rooms/climat/light`)
  for (const room of museum.rooms) expect(text).toContain(room.title.toUpperCase())
  expect(raw).toContain('\x1b[')
  expectPlainScreen(text)
})

test('root shows a real exhibit to open, not a placeholder', async () => {
  const { text } = await screen('/')
  const id = /curl -sL \S+\/expo\/(\S+)/.exec(text)?.[1]
  expect(museum.exhibits.some((e) => e.id === id), String(id)).toBe(true)
  expect((await screen(`/expo/${id}`)).status).toBe(200)
})

test('root marks lit rooms', async () => {
  const store = newStore()
  const dark = (await screen('/', store)).text
  expect(dark).not.toContain('☀')
  await store.light('espace')
  const lit = (await screen('/', store)).text
  expect(lit.match(/☀/g)).toHaveLength(1)
  expect(lit).toContain('☀ ESPACE')
  expectPlainScreen(lit)
})

test('every screen fits 80 columns with the production URL', async () => {
  const prod = 'https://musee-2046.quitaquota.workers.dev'
  const store = newStore()
  const paths = [
    '/', '/salles', '/credits', '/visite', '/nope',
    ...museum.rooms.map((r) => `/salle/${r.id}`),
    ...museum.exhibits.map((e) => `/expo/${e.id}`),
  ]
  for (const lighting of [false, true]) {
    if (lighting) for (const room of museum.rooms) await store.light(room.id)
    for (const path of paths) {
      const page = await render(path, store, prod)
      const lines = stripAnsi(page!.body).split('\n')
      for (const line of lines) expect([...line].length, `${path}: ${line}`).toBeLessThanOrEqual(80)
    }
  }
})

test('curl /visite points to the browser tour and the terminal rooms', async () => {
  const { status, text } = await screen('/visite')
  expect(status).toBe(200)
  expect(text).toContain(`${ORIGIN}/visite`)
  expect(text).toContain(`curl -sL ${ORIGIN}/salles`)
  expectPlainScreen(text)
})

test('/salles lists the rooms with exhibit counts and lit status', async () => {
  const store = newStore()
  await store.light('espace')
  const { status, text, raw } = await screen('/salles', store)
  expect(status).toBe(200)
  for (const room of museum.rooms) {
    const row = text.split('\n').find((l) => l.includes(room.id) && l.includes(room.title))
    expect(row, room.id).toBeDefined()
    expect(row).toContain(`${museum.exhibits.filter((e) => e.room === room.id).length} expo`)
    expect(row).toContain(room.id === 'espace' ? 'allumée' : 'éteinte')
  }
  expect(raw).toContain('\x1b[')
  expectPlainScreen(text)
})

test('/salle/<roomId> lists the exhibits by year', async () => {
  for (const room of museum.rooms) {
    const { status, text } = await screen(`/salle/${room.id}`)
    expect(status).toBe(200)
    expect(text).toContain(room.title.toUpperCase())
    const exhibits = sorted(room.id)
    expect(exhibits.length).toBeGreaterThan(0)
    let cursor = 0
    for (const e of exhibits) {
      const at = text.indexOf(e.id, cursor)
      expect(at, e.id).toBeGreaterThanOrEqual(cursor)
      cursor = at
      expect(text).toContain(e.title)
      expect(text).toContain(String(e.year))
      expect(text).toContain(e.kind === 'real' ? 'réel' : 'imaginé')
    }
    expectPlainScreen(text)
  }
})

test('/salle/<roomId> shows whether the room is lit', async () => {
  const store = newStore()
  expect((await screen('/salle/espace', store)).text).toContain('éteinte')
  expect((await screen('/salle/espace', store)).text).toContain('/api/rooms/espace/light')
  await store.light('espace')
  const after = (await screen('/salle/espace', store)).text
  expect(after).toContain('allumée')
  expect(after).not.toContain('éteinte')
  expect((await screen('/salle/sante', store)).text).toContain('éteinte')
})

test('/expo/<exhibitId> shows the full exhibit', async () => {
  for (const e of museum.exhibits) {
    const { status, text } = await screen(`/expo/${e.id}`)
    expect(status).toBe(200)
    expect(text).toContain(e.title)
    expect(text).toContain(String(e.year))
    expect(text).toContain(museum.rooms.find((r) => r.id === e.room)?.title)
    expect(text).toContain(e.kind === 'real' ? 'réel' : 'imaginé')
    expect(text.replace(/\s+/g, ' ')).toContain(e.summary.replace(/\s+/g, ' ').slice(0, 40))
    for (const url of e.sources) expect(text.replaceAll('\n', '')).toContain(url.slice(0, 60))
    expectPlainScreen(text)
  }
})

test('/expo wraps long bodies and sanitises angle brackets', async () => {
  const store = newStore()
  const exhibit = await store.add({
    title: 'Test <b>gras</b>',
    year: 2030,
    room: 'climat',
    kind: 'imagined',
    summary: 'Résumé <i>court</i>.',
    body: `${'mot '.repeat(60)}\n\n${'x'.repeat(200)}`,
    sources: [`https://example.org/${'a'.repeat(120)}`],
  })
  const { status, text } = await screen(`/expo/${exhibit.id}`, store)
  expect(status).toBe(200)
  expect(text).toContain('Test ')
  expectPlainScreen(text)
  const list = (await screen('/salle/climat', store)).text
  expect(list).toContain(exhibit.id)
  expectPlainScreen(list)
})

test('unknown rooms, exhibits and paths are readable 404s', async () => {
  for (const path of ['/salle/nope', '/salle', '/expo/nope', '/expo', '/nimporte/quoi', '/salle/<script>']) {
    const { status, text, raw } = await screen(path)
    expect(status, path).toBe(404)
    expect(text, path).toContain('Souvenir introuvable')
    expect(text, path).toContain(`${ORIGIN}/salles`)
    expect(raw).not.toContain('<')
    expectPlainScreen(text)
  }
})

test('trailing slashes and percent-encoding are tolerated', async () => {
  expect((await screen('/salles/')).status).toBe(200)
  expect((await screen('/salle/sante/')).status).toBe(200)
  expect((await screen('/expo/%zz')).status).toBe(404)
})

test('end to end: lighting a room over HTTP shows up in curl screens', async () => {
  const env = fakeEnv()
  const curl = { 'user-agent': 'curl/8.5.0' }
  const call = (path: string, init: RequestInit = {}) =>
    worker.fetch(new Request(`${ORIGIN}${path}`, { headers: curl, ...init }), env)
  expect(await (await call('/salles')).text()).not.toContain('allumée')
  expect((await call('/api/rooms/espace/light', { method: 'POST' })).status).toBe(200)
  const res = await call('/salles')
  expect(res.status).toBe(200)
  expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8')
  expect(stripAnsi(await res.text())).toContain('allumée')
})

const CREDIT_ENTRIES = [
  {
    slot: 'sentinel',
    file: 'sentinel.glb',
    source: `https://example.org/models/sentinel/${'a'.repeat(120)}`,
    licence: 'CC0-1.0',
    author: 'Ada Quaternius',
    scale: 1,
  },
  {
    slot: 'prop:bench',
    file: 'bench.glb',
    source: 'https://example.org/bench',
    licence: 'CC-BY-4.0',
    author: 'Bob <Kenney>',
    scale: 1,
  },
]

const manifestAssets = (respond: () => Response): Fetcher => {
  const base = fakeAssets()
  return {
    fetch: async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input)
      return new URL(url).pathname === '/models/manifest.json' ? respond() : base.fetch(input)
    },
  } as unknown as Fetcher
}

const creditsWith = (respond: () => Response) =>
  render('/credits', newStore(), ORIGIN, manifestAssets(respond))

test('/credits lists slot, author, licence and source for every entry', async () => {
  const page = await creditsWith(() => Response.json(CREDIT_ENTRIES))
  expect(page?.status).toBe(200)
  const text = stripAnsi(page!.body)
  expect(text).toContain('sentinel')
  expect(text).toContain('prop:bench')
  expect(text).toContain('Ada Quaternius')
  expect(text).toContain('Bob ‹Kenney>')
  expect(text).toContain('CC0-1.0')
  expect(text).toContain('CC-BY-4.0')
  expect(text).toContain('https://example.org/bench')
  expect(text.replaceAll('\n', '').replaceAll(' ', '')).toContain(`https://example.org/models/sentinel/${'a'.repeat(120)}`)
  expect(text).not.toContain('Aucun modèle externe')
  expectPlainScreen(text)
})

test('/credits says there is no external model when the manifest is missing, empty or invalid', async () => {
  const cases = [
    () => new Response('missing', { status: 404 }),
    () => new Response('<!doctype html>', { status: 200 }),
    () => Response.json({ not: 'an array' }),
    () => Response.json([]),
    () => Response.json([{ slot: 'sentinel' }]),
  ]
  for (const respond of cases) {
    const page = await creditsWith(respond)
    expect(page?.status).toBe(200)
    expect(stripAnsi(page!.body)).toContain('Aucun modèle externe')
  }
  const noAssets = await render('/credits', newStore(), ORIGIN)
  expect(noAssets?.status).toBe(200)
  expect(stripAnsi(noAssets!.body)).toContain('Aucun modèle externe')
  const throwing = {
    fetch: async () => {
      throw new Error('boom')
    },
  } as unknown as Fetcher
  expect(stripAnsi((await render('/credits', newStore(), ORIGIN, throwing))!.body)).toContain('Aucun modèle externe')
})

test('curl /credits over HTTP is text/plain and the root links to it', async () => {
  const env = fakeEnv({ ASSETS: manifestAssets(() => Response.json(CREDIT_ENTRIES)) })
  const res = await worker.fetch(
    new Request(`${ORIGIN}/credits`, { headers: { 'user-agent': 'curl/8.5.0' } }),
    env,
  )
  expect(res.status).toBe(200)
  expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8')
  const text = stripAnsi(await res.text())
  expect(text).toContain('Ada Quaternius')
  expectPlainScreen(text)
  expect((await screen('/')).text).toContain(`curl -sL ${ORIGIN}/credits`)
})
