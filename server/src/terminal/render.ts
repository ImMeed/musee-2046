export interface Room {
  id: string
  title: string
  theme: string
  order: number
}

export interface Exhibit {
  id: string
  title: string
  year: number
  room: string
  kind: 'real' | 'imagined'
  summary: string
  body: string
  sources: string[]
}

export interface Catalog {
  rooms: Room[]
  exhibits: Exhibit[]
}

const WIDTH = 72
const cyan = (value: string) => `\x1b[38;2;111;224;214m${value}\x1b[0m`
const gold = (value: string) => `\x1b[38;2;248;197;116m${value}\x1b[0m`
const dim = (value: string) => `\x1b[38;2;165;174;183m${value}\x1b[0m`
const violet = (value: string) => `\x1b[38;2;191;161;245m${value}\x1b[0m`
const rule = '─'.repeat(WIDTH)
const smallRule = '·'.repeat(WIDTH)
const clean = (value: string) => Array.from(value, (char) => {
  const code = char.codePointAt(0) ?? 0
  return code < 32 || code === 127 ? ' ' : char
}).join('').trim()
const frameLine = (value: string, preserveIndent = false) => (`│  ${Array.from(preserveIndent ? value : clean(value)).slice(0, WIDTH - 4).join('')}`).padEnd(WIDTH - 1) + '│'

function wrap(value: string, indent = ''): string {
  const words = clean(value).split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = indent
  for (const word of words) {
    if (Array.from(`${indent}${word}`).length > WIDTH) {
      if (line.trim()) lines.push(line)
      const chars = Array.from(word)
      const chunkSize = WIDTH - Array.from(indent).length
      while (chars.length > chunkSize) lines.push(`${indent}${chars.splice(0, chunkSize).join('')}`)
      line = `${indent}${chars.join('')}`
      continue
    }
    const next = line.trim() ? `${line} ${word}` : `${indent}${word}`
    if (Array.from(next).length > WIDTH && line.trim()) {
      lines.push(line)
      line = `${indent}${word}`
    } else {
      line = next
    }
  }
  if (line.trim()) lines.push(line)
  return lines.join('\n')
}

function heading(title: string, subtitle: string): string {
  return [
    cyan('╭' + '─'.repeat(WIDTH - 2) + '╮'),
    gold(frameLine(`MUSÉE 2046  /  ${title}`)),
    dim(frameLine(subtitle)),
    cyan('╰' + '─'.repeat(WIDTH - 2) + '╯'),
  ].join('\n')
}

function signalArt(): string {
  const line = (value: string, color = dim) => color(frameLine(value, true))
  return [
    violet('╭' + '─'.repeat(WIDTH - 2) + '╮'),
    line('  MUSÉE 2046  /  TRANSMISSION TEMPORELLE     SIGNAL 00:46', gold),
    violet('├' + '─'.repeat(WIDTH - 2) + '┤'),
    line(''),
    line('        [ DÉPART ]                         [ HORIZON ]', dim),
    line('          2026                               2046', gold),
    line('           ◉ ═══════╪════════╪═══════════════▶ ◈', cyan),
    line('           │        2032     2039              │', dim),
    line('           │                                   │', violet),
    line('           │       LE FUTUR A ÉTÉ VU.          │', gold),
    line('           │                                   │', violet),
    line('           ╰◀ ·   ·  ·    ·   ◀───────────────╯', violet),
    line('                RETOUR / SOUVENIRS EFFACÉS', dim),
    line(''),
    violet('╰' + '─'.repeat(WIDTH - 2) + '╯'),
  ].join('\n')
}

function command(origin: string, path: string): string {
  return `curl -sL ${origin}${path}`
}

export function renderHome(origin: string): string {
  return [
    signalArt(),
    '',
    gold('  MÉMOIRE 001  /  TRANSMISSION INCOMPLÈTE'),
    '',
    '  Vous êtes revenu en 2026 avec des fragments de 2046.',
    '  Ce musée rassemble les réussites de 2006 à 2046.',
    '  Explorez ses salles avant que les souvenirs ne disparaissent.',
    '',
    dim(smallRule),
    gold('  SAUVEGARDER LES SOUVENIRS  /  CHOISISSEZ VOTRE CHEMIN'),
    '',
    `  ${gold('01  ENTRER')}      /salles`,
    `      ${command(origin, '/salles')}`,
    `  ${gold('02  EXPLORER')}    /salle/climat`,
    `      ${command(origin, '/salle/climat')}`,
    `  ${gold('03  DÉCOUVRIR')}   /expo/EXHIBIT_ID`,
    `      ${command(origin, '/expo/EXHIBIT_ID')}`,
    `  ${gold('04  RALLUMER')}    /api/rooms/climat/light`,
    `    curl -d '' ${origin}/api/rooms/climat/light`,
    '',
    dim('  Même collection dans votre navigateur. Aucun compte nécessaire.'),
    '',
  ].join('\n')
}

export function renderRooms(origin: string, catalog: Catalog): string {
  const rooms = [...catalog.rooms].sort((a, b) => a.order - b.order)
  return [
    heading('SALLES', `${rooms.length} salles  |  ${catalog.exhibits.length} œuvres`),
    '',
    ...rooms.flatMap((room, index) => [
      gold(`  ${String(index + 1).padStart(2, '0')} / ${clean(room.title).toUpperCase()}`),
      wrap(room.theme, '      '),
      dim(`      ${command(origin, `/salle/${encodeURIComponent(room.id)}`)}`),
      '',
    ]),
    cyan(rule),
    dim(`  Retour : ${command(origin, '/')}`),
    '',
  ].join('\n')
}

export function renderRoom(origin: string, catalog: Catalog, id: string): string | null {
  const room = catalog.rooms.find((item) => item.id === id)
  if (!room) return null
  const exhibits = catalog.exhibits.filter((item) => item.room === id).sort((a, b) => a.year - b.year)
  return [
    heading(clean(room.title).toUpperCase(), `${exhibits.length} œuvres  |  Salle ${clean(room.id)}`),
    '',
    wrap(room.theme, '  '),
    '',
    ...exhibits.flatMap((exhibit) => [
      gold(`  ${exhibit.year} / ${clean(exhibit.title)}`),
      wrap(exhibit.summary, '        '),
      dim(`        ${command(origin, `/expo/${encodeURIComponent(exhibit.id)}`)}`),
      '',
    ]),
    cyan(rule),
    dim(`  Salles : ${command(origin, '/salles')}`),
    '',
  ].join('\n')
}

export function renderExhibit(origin: string, catalog: Catalog, id: string): string | null {
  const exhibit = catalog.exhibits.find((item) => item.id === id)
  if (!exhibit) return null
  const room = catalog.rooms.find((item) => item.id === exhibit.room)
  return [
    heading(clean(exhibit.title).toUpperCase(), `${exhibit.year}  |  ${clean(room?.title ?? exhibit.room)}`),
    '',
    gold(`  ${exhibit.kind === 'real' ? 'ARCHIVE VÉRIFIÉE' : 'SOUVENIR DU FUTUR'}`),
    '',
    wrap(exhibit.summary, '  '),
    '',
    ...exhibit.body.split(/\n\s*\n/).flatMap((paragraph) => [wrap(paragraph, '  '), '']),
    ...(exhibit.sources.length ? [
      gold('  SOURCES'),
      ...exhibit.sources.map((source) => wrap(source, '  ')),
      '',
    ] : []),
    cyan(rule),
    dim(`  Salle : ${command(origin, `/salle/${encodeURIComponent(exhibit.room)}`)}`),
    '',
  ].join('\n')
}

export function renderError(origin: string, message: string): string {
  return [heading('ARCHIVE INTROUVABLE', 'Le souvenir demandé a disparu.'), '', wrap(message, '  '), '', `  ${command(origin, '/salles')}`, ''].join('\n')
}
