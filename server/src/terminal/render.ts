import type { Exhibit, Museum, Room, RoomId } from '../../../web/src/shared/types.ts'
import type { Store } from '../store.ts'
import { loadCredits, type Credit } from './credits.ts'
import { renderHome, type HomeContext } from './ticket.ts'

const TERMINAL_UA = /^(curl\/|wget\/|httpie\/)/i

export function isTerminalClient(userAgent: string | null, _accept: string | null): boolean {
  return TERMINAL_UA.test(userAgent ?? '')
}

const style = (code: number, text: string) => `\x1b[${code}m${text}\x1b[0m`
const bold = (t: string) => style(1, t)
const dim = (t: string) => style(2, t)
const gold = (t: string) => style(33, t)
const goldBold = (t: string) => style(93, t)
const green = (t: string) => style(32, t)
const cyan = (t: string) => style(36, t)

const WIDTH = 78
const INDENT = '  '

// Data can contain anything: keep the output free of "<" and terminal escapes.
// eslint-disable-next-line no-control-regex
const clean = (s: string) => s.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').replaceAll('<', '‹')

const pad = (text: string, width: number) => text + ' '.repeat(Math.max(0, width - [...text].length))

// The jury reads at 80 columns. A URL must never be cut, so a command goes on
// the label's line when it fits, on its own indented line otherwise, and flush
// left as a last resort.
const MAX_COLUMNS = 80
const fits = (line: string) => [...line].length <= MAX_COLUMNS

function command(label: string, cmd: string): string[] {
  if (fits(`${INDENT}${label} ${cmd}`)) return [`${INDENT}${label} ${cmd}`]
  return [`${INDENT}${label}`, fits(`${INDENT}${cmd}`) ? `${INDENT}${cmd}` : cmd]
}

/** The first exhibit whose detail command fits on one 80-column line. */
const exampleExhibit = (origin: string, exhibits: Exhibit[]) =>
  exhibits.find((e) => fits(`curl -sL ${origin}/expo/${e.id}`))

function wrap(text: string, width: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of clean(text).split(/\s+/).filter(Boolean)) {
    let rest = [...word]
    while (rest.length > width) {
      if (line) lines.push(line)
      line = ''
      lines.push(rest.slice(0, width).join(''))
      rest = rest.slice(width)
    }
    const piece = rest.join('')
    if (!line) line = piece
    else if ([...line].length + 1 + rest.length <= width) line += ` ${piece}`
    else {
      lines.push(line)
      line = piece
    }
  }
  if (line) lines.push(line)
  return lines
}

const indented = (text: string, width = WIDTH - INDENT.length, color = (t: string) => t) =>
  wrap(text, width).map((l) => INDENT + color(l))

const titleBar = (title: string) => [
  '',
  INDENT + gold(bold(clean(title))),
  INDENT + dim('─'.repeat(40)),
]

const kindLabel = (e: Exhibit) => (e.kind === 'real' ? 'réel' : 'imaginé')
const kindColor = (e: Exhibit, text: string) => (e.kind === 'real' ? green(text) : cyan(text))
const roomsInOrder = (museum: Museum): Room[] =>
  [...museum.rooms].sort((a, b) => a.order - b.order)
const count = (museum: Museum, room: RoomId) =>
  museum.exhibits.filter((e) => e.room === room).length

function table(columns: { label: string; width: number }[], rows: string[][]): string[] {
  const format = (values: string[], header = false): string[] => {
    const cells = values.map((value, i) => wrap(value, columns[i]!.width))
    const height = Math.max(...cells.map((cell) => cell.length))
    return Array.from({ length: height }, (_, line) =>
      INDENT + cells.map((cell, column) => {
        const value = cell[line] ?? ''
        const padded = pad(value, columns[column]!.width)
        return header ? bold(padded) : padded
      }).join('  ').trimEnd(),
    )
  }
  const rule = INDENT + dim('─'.repeat(columns.reduce((sum, column) => sum + column.width, 0) + (columns.length - 1) * 2))
  return [
    ...format(columns.map((column) => column.label), true),
    rule,
    ...rows.flatMap((row) => format(row)),
  ]
}

function roomsScreen(origin: string, museum: Museum, lit: ReadonlySet<RoomId>): string {
  const ordered = roomsInOrder(museum)
  const first = ordered[0]?.id ?? 'sante'
  const columns = [
    { label: 'ID', width: 12 },
    { label: 'SALLE', width: 22 },
    { label: 'EXPOS', width: 8 },
    { label: 'ÉTAT', width: 12 },
  ]
  const rows = ordered.map((room) => {
    const n = count(museum, room.id)
    const state = lit.has(room.id) ? 'allumée' : 'éteinte'
    return [room.id, clean(room.title), `${n} expo${n > 1 ? 's' : ''}`, state]
  })
  return [
    ...titleBar('LES SALLES'),
    '',
    ...table(columns, rows),
    '',
    ...ordered.flatMap((room) => [
      `${INDENT}${gold(room.id)}`,
      ...indented(room.theme, WIDTH - INDENT.length, dim),
      '',
    ]),
    ...command('Entrer :', `curl -sL ${origin}/salle/${first}`),
    ...command('Rallumer :', `curl -X POST ${origin}/api/rooms/${first}/light`),
    '',
  ].join('\n')
}

function roomScreen(origin: string, museum: Museum, room: Room, isLit: boolean): string {
  const exhibits = museum.exhibits
    .filter((e) => e.room === room.id)
    .sort((a, b) => a.year - b.year || a.title.localeCompare(b.title))
  const hang = ' '.repeat(18)
  const rows = exhibits.flatMap((e) => {
    const [first = '', ...more] = wrap(e.title, WIDTH - 18 + INDENT.length - 2)
    return [
      `${INDENT}${gold(String(e.year))}  ${kindColor(e, pad(kindLabel(e), 8))}  ${bold(first)}`,
      ...more.map((l) => `${INDENT}${hang.slice(2)}${bold(l)}`),
      `${INDENT}${hang.slice(2)}${dim(clean(e.id))}`,
    ]
  })
  const state = isLit
    ? [`${INDENT}${goldBold('☀ allumée')}`]
    : [`${INDENT}${dim('○ éteinte')}`, ...command('Rallumer :', `curl -X POST ${origin}/api/rooms/${room.id}/light`)]
  const example = exampleExhibit(origin, exhibits)
  return [
    ...titleBar(`SALLE ${room.title.toUpperCase()}`),
    ...indented(room.theme, WIDTH - 2, dim),
    ...state,
    '',
    ...(rows.length > 0 ? rows : [`${INDENT}Cette salle est vide pour le moment.`]),
    '',
    ...(example ? command('Détail :', `curl -sL ${origin}/expo/${example.id}`) : []),
    ...command('Salles :', `curl -sL ${origin}/salles`),
    '',
  ].join('\n')
}

function exhibitScreen(origin: string, museum: Museum, e: Exhibit): string {
  const room = museum.rooms.find((r) => r.id === e.room)
  const paragraphs = e.body.split(/\n\s*\n/).flatMap((p) => [...indented(p), ''])
  return [
    ...titleBar(e.title),
    `${INDENT}${gold(String(e.year))} · ${clean(room?.title ?? e.room)} · ${kindColor(e, kindLabel(e))}`,
    '',
    ...indented(e.summary, WIDTH - 2, bold),
    '',
    ...paragraphs,
    ...(e.sources.length > 0
      ? [`${INDENT}${bold('Sources')}`, ...e.sources.flatMap((s) => indented(s, WIDTH - 2, dim))]
      : []),
    '',
    ...(room ? command('Salle :', `curl -sL ${origin}/salle/${room.id}`) : []),
    ...command('Toutes les salles :', `curl -sL ${origin}/salles`),
    '',
  ].join('\n')
}

function creditsScreen(origin: string, credits: Credit[]): string {
  const rows = credits.flatMap((c) => [
    `${INDENT}${bold(clean(c.slot))}`,
    ...indented(`${c.author} · ${c.licence}`, WIDTH - 4).map((l) => INDENT + l),
    ...indented(c.source, WIDTH - 4, dim).map((l) => INDENT + l),
    '',
  ])
  return [
    ...titleBar('CRÉDITS'),
    '',
    ...(credits.length > 0 ? rows : [`${INDENT}Aucun modèle externe.`, '']),
    ...command('Accueil :', `curl -sL ${origin}/`),
  ].join('\n')
}

function tourScreen(origin: string): string {
  return [
    ...titleBar('LA VISITE 3D'),
    '',
    `${INDENT}La visite guidée en 3D se parcourt dans un navigateur :`,
    `${INDENT}${origin}/visite`,
    '',
    ...command('Dans le terminal, la visite commence ici :', `curl -sL ${origin}/salles`),
    '',
  ].join('\n')
}

/** Lit rooms and a copyable example for the root ticket. */
function homeContext(origin: string, museum: Museum, lit: ReadonlySet<RoomId>): HomeContext {
  const rooms = roomsInOrder(museum)
  const room = rooms.find((r) => r.id === 'climat') ?? rooms[0]
  const inRoom = museum.exhibits
    .filter((e) => e.room === room?.id)
    .sort((a, b) => a.year - b.year || a.title.localeCompare(b.title))
  const exhibit = exampleExhibit(origin, inRoom) ?? exampleExhibit(origin, museum.exhibits)
  return {
    rooms: rooms.map((r) => ({ id: r.id, title: clean(r.title), lit: lit.has(r.id) })),
    room: room?.id ?? 'climat',
    exhibit: exhibit?.id ?? 'ID',
  }
}

function notFound(path: string, hint: string[] = []): string {
  const shown = path.length > 50 ? `${path.slice(0, 50)}…` : path
  return [
    '',
    `  ${bold('Souvenir introuvable…')}`,
    `  Rien à l'adresse : ${clean(shown)}`,
    ...hint.map((l) => INDENT + l),
    '',
  ].join('\n')
}

function decode(segment: string): string | null {
  try {
    return decodeURIComponent(segment)
  } catch {
    return null
  }
}

export async function render(
  rawPath: string,
  store: Store,
  origin: string,
  assets?: Pick<Fetcher, 'fetch'>,
): Promise<{ status: number; body: string } | null> {
  if (rawPath.startsWith('/api/')) return null
  const path = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') || '/' : rawPath
  const back = `Les salles : curl -sL ${origin}/salles`
  const ok = (body: string) => ({ status: 200, body })
  const missing = (...hint: string[]) => ({ status: 404, body: notFound(rawPath, hint) })

  const [museum, litRooms] = await Promise.all([store.museum(), store.litRooms()])
  const lit = new Set(litRooms)

  if (path === '/') return ok(renderHome(origin, homeContext(origin, museum, lit)))
  if (path === '/salles') return ok(roomsScreen(origin, museum, lit))
  if (path === '/credits') return ok(creditsScreen(origin, await loadCredits(assets)))
  if (path === '/visite') return ok(tourScreen(origin))

  const room = /^\/salle\/([^/]+)$/.exec(path)
  if (room) {
    const id = decode(room[1]!)
    const found = museum.rooms.find((r) => r.id === id)
    if (found) return ok(roomScreen(origin, museum, found, lit.has(found.id)))
    return missing("Cette salle n'existe pas.", back)
  }

  const expo = /^\/expo\/([^/]+)$/.exec(path)
  if (expo) {
    const id = decode(expo[1]!)
    const found = museum.exhibits.find((e) => e.id === id)
    if (found) return ok(exhibitScreen(origin, museum, found))
    return missing("Cette expo n'existe pas.", back)
  }

  return missing(back)
}
