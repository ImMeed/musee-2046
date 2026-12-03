// Local visual preview without workerd.
// Run: node --experimental-strip-types src/terminal/preview.mjs [path]
import { readFile } from 'node:fs/promises'
import { renderError, renderExhibit, renderHome, renderRoom, renderRooms } from './render.ts'

const origin = process.env.ORIGIN ?? 'http://localhost:8787'
const path = process.argv[2] ?? '/'

async function main() {
  if (path === '/') return renderHome(origin)
  let catalog
  try {
    catalog = JSON.parse(await readFile(new URL('../../../web/public/data/exhibits.json', import.meta.url), 'utf8'))
  } catch {
    return renderError(origin, 'Le catalogue partagé n’est pas encore présent dans web/public/data/exhibits.json.')
  }
  if (path === '/salles') return renderRooms(origin, catalog)
  if (path.startsWith('/salle/')) return renderRoom(origin, catalog, path.slice('/salle/'.length)) ?? renderError(origin, 'Salle introuvable.')
  if (path.startsWith('/expo/')) return renderExhibit(origin, catalog, path.slice('/expo/'.length)) ?? renderError(origin, 'Œuvre introuvable.')
  return renderError(origin, 'Adresse inconnue.')
}

process.stdout.write(`${await main()}\n`)
