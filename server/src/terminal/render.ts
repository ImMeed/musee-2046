import type { Exhibit, Museum, Room, RoomId } from '../../../web/src/shared/types.ts'
import type { Store } from '../store.ts'
import { loadCredits, type Credit } from './credits.ts'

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

function center(text: string, width: number): string {
  const room = Math.max(0, width - [...text].length)
  const left = Math.floor(room / 2)
  return ' '.repeat(left) + text + ' '.repeat(room - left)
}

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

function map(rooms: Room[], lit: ReadonlySet<RoomId>): string[] {
  const cell = 14
  const perRow = 3
  const bar = (l: string, m: string, r: string) =>
    INDENT + l + Array.from({ length: perRow }, () => '─'.repeat(cell)).join(m) + r
  const out = [bar('┌', '┬', '┐')]
  for (let i = 0; i < rooms.length; i += perRow) {
    const row: (Room | 'entry' | null)[] = rooms.slice(i, i + perRow)
    if (row.length < perRow) row.push('entry')
    while (row.length < perRow) row.push(null)
    const names = row.map((r) => {
      if (r === 'entry') return dim(center('ENTRÉE ▲', cell))
      if (!r) return ' '.repeat(cell)
      const name = center(clean(r.title).toUpperCase(), cell)
      return lit.has(r.id) ? goldBold(name) : bold(name)
    })
    const states = row.map((r) => {
      if (r === 'entry') return dim(center('vous êtes ici', cell))
      if (!r) return ' '.repeat(cell)
      return lit.has(r.id) ? goldBold(center('☀ allumée', cell)) : dim(center('○ éteinte', cell))
    })
    out.push(INDENT + '│' + names.join('│') + '│', INDENT + '│' + states.join('│') + '│')
    if (i + perRow < rooms.length) out.push(bar('├', '┼', '┤'))
  }
  out.push(bar('└', '┴', '┘'))
  return out
}

function home(origin: string, museum: Museum, lit: ReadonlySet<RoomId>): string {
  const first = roomsInOrder(museum)[0]?.id ?? 'sante'
  const sample = museum.exhibits[0]?.id ?? 'vaccins-arnm'
  return [
    '',
    gold(bold('  MUSÉE 2046')),
    dim('  ' + '─'.repeat(40)),
    '',
    '  Vous avez écrit à une IA obscure : elle a répondu "2046".',
    '  Ce musée garde vingt ans de progrès, de 2006 à 2046.',
    "  Les souvenirs du futur s'effacent : rallumez les salles.",
    '',
    ...map(roomsInOrder(museum), lit),
    '',
    bold('  Commandes'),
    `  curl -sL ${origin}/salles ${dim('les salles et leur état')}`,
    `  curl -sL ${origin}/salle/${first} ${dim('les expos d\'une salle')}`,
    `  curl -sL ${origin}/expo/${sample} ${dim('une expo en détail')}`,
    `  curl -X POST ${origin}/api/rooms/${first}/light ${dim('rallumer')}`,
    `  curl -sL ${origin}/credits ${dim('modèles 3D et auteurs')}`,
    dim('  salles : ' + roomsInOrder(museum).map((r) => r.id).join(' ')),
    '',
  ].join('\n')
}

function roomsScreen(origin: string, museum: Museum, lit: ReadonlySet<RoomId>): string {
  const ordered = roomsInOrder(museum)
  const first = ordered[0]?.id ?? 'sante'
  const rows = ordered.flatMap((room) => {
    const n = count(museum, room.id)
    const state = lit.has(room.id) ? goldBold('☀ allumée') : dim('○ éteinte')
    const label = pad(`${n} expo${n > 1 ? 's' : ''}`, 8)
    return [
      `${INDENT}${bold(pad(room.id, 10))} ${pad(clean(room.title), 10)} ${label} ${state}`,
      ...indented(room.theme, WIDTH - 4, dim).map((l) => `  ${l}`),
    ]
  })
  return [
    ...titleBar('LES SALLES'),
    '',
    ...rows,
    '',
    `${INDENT}Entrer : curl -sL ${origin}/salle/${first}`,
    `${INDENT}Rallumer : curl -X POST ${origin}/api/rooms/${first}/light`,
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
    ? goldBold('☀ allumée')
    : `${dim('○ éteinte')}  ${dim(`curl -X POST ${origin}/api/rooms/${room.id}/light`)}`
  return [
    ...titleBar(`SALLE ${room.title.toUpperCase()}`),
    ...indented(room.theme, WIDTH - 2, dim),
    `${INDENT}${state}`,
    '',
    ...(rows.length > 0 ? rows : [`${INDENT}Cette salle est vide pour le moment.`]),
    '',
    ...(exhibits[0] ? [`${INDENT}Détail : curl -sL ${origin}/expo/${exhibits[0].id}`] : []),
    '',
  ].join('\n')
}

function exhibitScreen(museum: Museum, e: Exhibit): string {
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
  ].join('\n')
}

function creditsScreen(credits: Credit[]): string {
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
  ].join('\n')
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

  if (path === '/') return ok(home(origin, museum, lit))
  if (path === '/salles') return ok(roomsScreen(origin, museum, lit))
  if (path === '/credits') return ok(creditsScreen(await loadCredits(assets)))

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
    if (found) return ok(exhibitScreen(museum, found))
    return missing("Cette expo n'existe pas.", back)
  }

  return missing(back)
}
