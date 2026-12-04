// Preview the Worker terminal renderer without starting workerd.
// Run from server/: node --experimental-strip-types src/terminal/preview.mjs [path]
import { readFile } from 'node:fs/promises'
import { render } from './render.ts'

const origin = process.env.ORIGIN ?? 'http://localhost:8787'
const path = process.argv[2] ?? '/'
const seedUrl = new URL('../../../web/public/data/exhibits.json', import.meta.url)
const museum = JSON.parse(await readFile(seedUrl, 'utf8'))
const litRooms = process.env.LIT_ROOM ? [process.env.LIT_ROOM] : []

const store = {
  museum: async () => museum,
  litRooms: async () => litRooms,
}

const result = await render(path, store, origin)
process.stdout.write(`${result?.body ?? 'Path not handled by terminal renderer.'}\n`)
