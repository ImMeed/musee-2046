// Local dev server that runs the real Worker (src/index.ts) on plain Node,
// without workerd. Use it when `wrangler dev` is unstable on your machine.
//
//   npm run dev:node                      # http://127.0.0.1:8787
//   PORT=8790 HOST=0.0.0.0 npm run dev:node
//   KV_FILE=.wrangler/node-kv.json npm run dev:node   # keep lit rooms across restarts
//
// Bindings, all local: ASSETS serves ../web/dist like Workers Static Assets
// (single-page-application fallback); MUSEUM_KV is an in-memory map, never the
// production namespace; GROQ_* come from the environment or .dev.vars.
// Needs Node >= 22.7 for --experimental-transform-types (see package.json).
import { createServer, request as httpRequest } from 'node:http'
import { existsSync } from 'node:fs'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, extname, resolve, sep } from 'node:path'
import worker from '../src/index.ts'

const here = import.meta.dirname
const PORT = Number(process.env.PORT ?? 8787)
const HOST = process.env.HOST ?? '127.0.0.1'
const ASSET_DIR = resolve(here, '../../web/dist')
const KV_FILE = process.env.KV_FILE ? resolve(here, '..', process.env.KV_FILE) : null

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.webm': 'video/webm',
}

async function fileFor(pathname) {
  let path
  try {
    path = resolve(ASSET_DIR, `.${decodeURIComponent(pathname)}`)
  } catch {
    return null
  }
  if (path !== ASSET_DIR && !path.startsWith(ASSET_DIR + sep)) return null
  for (const candidate of [path, resolve(path, 'index.html')]) {
    const info = await stat(candidate).catch(() => null)
    if (info?.isFile()) return candidate
  }
  return null
}

/** env.ASSETS: web/dist, with Workers' single-page-application fallback. */
const ASSETS = {
  async fetch(input, init) {
    const request = input instanceof Request ? input : new Request(input, init)
    const { pathname } = new URL(request.url)
    const file = (await fileFor(pathname)) ?? (await fileFor('/index.html'))
    if (!file) return new Response(`Missing ${ASSET_DIR}: run \`npm run build\` in web/.`, { status: 404 })
    const type = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream'
    const body = request.method === 'HEAD' ? null : await readFile(file)
    return new Response(body, { headers: { 'content-type': type } })
  },
  connect() {
    throw new Error('ASSETS.connect is not available in the Node dev server')
  },
}

/** env.MUSEUM_KV: in memory, optionally mirrored to a local JSON file. */
class LocalKV {
  constructor(file) {
    this.file = file
    this.data = new Map()
  }
  async load() {
    if (this.file && existsSync(this.file)) {
      this.data = new Map(Object.entries(JSON.parse(await readFile(this.file, 'utf8'))))
    }
  }
  async save() {
    if (!this.file) return
    await mkdir(dirname(this.file), { recursive: true })
    await writeFile(this.file, JSON.stringify(Object.fromEntries(this.data), null, 2))
  }
  async get(key, options) {
    const value = this.data.get(key) ?? null
    const type = typeof options === 'string' ? options : options?.type
    return value !== null && type === 'json' ? JSON.parse(value) : value
  }
  async put(key, value) {
    this.data.set(key, typeof value === 'string' ? value : JSON.stringify(value))
    await this.save()
  }
  async delete(key) {
    this.data.delete(key)
    await this.save()
  }
  async list({ prefix = '' } = {}) {
    const keys = [...this.data.keys()].filter((name) => name.startsWith(prefix)).map((name) => ({ name }))
    return { keys, list_complete: true, cacheStatus: null }
  }
}

async function devVars() {
  const file = resolve(here, '../.dev.vars')
  if (!existsSync(file)) return {}
  const vars = {}
  for (const line of (await readFile(file, 'utf8')).split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line)
    if (match) vars[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2')
  }
  return vars
}

async function wranglerVars() {
  const text = await readFile(resolve(here, '../wrangler.jsonc'), 'utf8')
  return JSON.parse(text.replace(/^\s*\/\/.*$/gm, '')).vars ?? {}
}

/** Refuse to start if something already answers on the port: two dev servers
 *  on one port silently split or steal requests. */
function portTaken() {
  return new Promise((done) => {
    const probe = httpRequest({ host: HOST === '0.0.0.0' ? '127.0.0.1' : HOST, port: PORT, path: '/', timeout: 800 })
    probe.on('response', (res) => {
      res.resume()
      done(true)
    })
    probe.on('timeout', () => {
      probe.destroy()
      done(true)
    })
    probe.on('error', () => done(false))
    probe.end()
  })
}

const kv = new LocalKV(KV_FILE)
await kv.load()
const fileVars = await devVars()
const env = {
  ASSETS,
  MUSEUM_KV: kv,
  ...(await wranglerVars()),
  GROQ_API_KEY: process.env.GROQ_API_KEY ?? fileVars.GROQ_API_KEY ?? '',
  ...(process.env.GROQ_MODEL || fileVars.GROQ_MODEL ? { GROQ_MODEL: process.env.GROQ_MODEL ?? fileVars.GROQ_MODEL } : {}),
}

if (!existsSync(resolve(ASSET_DIR, 'data/exhibits.json'))) {
  console.warn(`! ${ASSET_DIR}/data/exhibits.json is missing: run \`npm run build\` in web/ first.`)
}
if (await portTaken()) {
  console.error(`✗ Something already answers on ${HOST}:${PORT}. Stop it (or a stale workerd) or set PORT.`)
  process.exit(1)
}

const ctx = { waitUntil: (promise) => promise.catch((err) => console.error('waitUntil:', err)), passThroughOnException() {}, props: {} }

const server = createServer(async (req, res) => {
  const started = performance.now()
  try {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const headers = new Headers()
    for (const [name, value] of Object.entries(req.headers)) {
      if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value)
    }
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD'
    // Behind an HTTPS tunnel, print https:// commands like the deployed Worker.
    const forwarded = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim()
    const scheme = forwarded === 'https' ? 'https' : 'http'
    const request = new Request(`${scheme}://${req.headers.host ?? `${HOST}:${PORT}`}${req.url}`, {
      method: req.method,
      headers,
      body: hasBody ? Buffer.concat(chunks) : undefined,
    })
    const response = await worker.fetch(request, env, ctx)
    const out = {}
    response.headers.forEach((value, name) => {
      if (name !== 'set-cookie') out[name] = value
    })
    const cookies = response.headers.getSetCookie()
    if (cookies.length) out['set-cookie'] = cookies
    const body = req.method === 'HEAD' ? null : Buffer.from(await response.arrayBuffer())
    res.writeHead(response.status, out)
    res.end(body)
    console.log(`${req.method} ${req.url} ${response.status} ${(performance.now() - started).toFixed(0)}ms`)
  } catch (err) {
    console.error(`${req.method} ${req.url} failed:`, err)
    if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('Erreur interne du serveur de développement.\n')
  }
})

server.listen({ port: PORT, host: HOST, exclusive: true }, () => {
  console.log(`Musée 2046 Worker on Node: http://${HOST}:${PORT}  (assets: web/dist, KV: ${KV_FILE ?? 'in memory'})`)
})
process.on('unhandledRejection', (err) => console.error('unhandled rejection:', err))
