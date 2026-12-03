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
const rule = '─'.repeat(WIDTH)
const clean = (value: string) => Array.from(value, (char) => {
  const code = char.codePointAt(0) ?? 0
  return code < 32 || code === 127 ? ' ' : char
}).join('').trim()
const frameLine = (value: string) => (`│  ${Array.from(clean(value)).slice(0, WIDTH - 4).join('')}`).padEnd(WIDTH - 1) + '│'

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

function command(origin: string, path: string): string {
  return `curl -sL ${origin}${path}`
}

// ── Home: the return ticket ──────────────────────────────────────────────
// The opening screen is a museum ticket, aller-retour 2026 ⇄ 2046. Its big
// "2046" is printed sharp where 2026 and 2046 agree ("20") and fades where
// only the future was ("46"): ink thins from █ to ░ and drifts off as dust.
// Warm amber is 2026, violet is 2046, ash is what is being forgotten.
// Colours are mid-tones so the ticket reads on dark and light terminals; all
// running text keeps the terminal's own foreground.

type Rgb = readonly [number, number, number]
const AMBER: Rgb = [224, 160, 64]
const VIOLET: Rgb = [155, 127, 230]
const ASH: Rgb = [138, 135, 152]
const PAPER: Rgb = [150, 132, 104]
const paint = (rgb: Rgb, value: string, bold = false) =>
  `\x1b[${bold ? '1;' : ''}38;2;${rgb.join(';')}m${value}\x1b[0m`
const strong = (value: string) => `\x1b[1m${value}\x1b[0m`
const lerp = (a: number, b: number, t: number) => Math.round(a + (b - a) * t)
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
/** 0 = remembered (amber), 0.5 = 2046 (violet), 1 = forgotten (ash). */
const memory = (t: number): Rgb => (t < 0.5 ? mix(AMBER, VIOLET, t * 2) : mix(VIOLET, ASH, t * 2 - 1))
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g')
const visible = (value: string) => Array.from(value.replace(ANSI, '')).length
const fill = (value: string, width: number) => value + ' '.repeat(Math.max(0, width - visible(value)))

/** 8×12-pixel numerals in half blocks, eroded left to right. Hand-set. */
export const NUMERALS = [
  ' ▄████▄     ▄████▄        ▄█▓     ▄░░▒▒▄  ·     ·  ·',
  '▀▀    ██   ██    ██     ▄▓▀▓▒    ▒▒    ▀·   ░',
  '    ▄█▀    ██    ██   ▄▓▀  █▓    ▒░▄▒░░░ ··    ·',
  '  ▄█▀      ██    ██   ██▄▄▄█▓▄   ▒▒    ░░       ·',
  '▄█▀        ██    ██   ▀▀▀▀▀█▒▀   ▒▒    ░░· ·   ·',
  '████████    ▀████▀         ▓▒     ▀▒▒▒░░',
] as const

/**
 * Memory tone of numeral column x: the century "20" stays amber, "4" turns to
 * violet, "6" holds violet while it thins, and only the dust goes to ash.
 */
function numeralTone(x: number): number {
  if (x <= 19) return 0
  if (x <= 33) return ((x - 19) / 14) * 0.5
  if (x <= 40) return 0.5 + ((x - 33) / 7) * 0.08
  return Math.min(1, 0.58 + ((x - 40) / 12) * 0.42)
}

/** Colours one numeral row column by column, merging runs of equal colour. */
function numeralRow(row: string): string {
  const chars = Array.from(row)
  let out = ''
  let run = ''
  let runStep = -1
  chars.forEach((char, x) => {
    const step = Math.round(numeralTone(x) * 12)
    if (char !== ' ' && step !== runStep && run) {
      out += runStep < 0 ? run : paint(memory(runStep / 12), run)
      run = ''
    }
    if (char !== ' ' && !run.trim()) {
      out += run
      run = ''
      runStep = step
    }
    run += char
  })
  return out + (runStep < 0 ? run : paint(memory(runStep / 12), run))
}

const FACE = 57 // inner width of the ticket's face
const STUB = 19 // inner width of the tear-off stub

function ticket(): string[] {
  const frame = (value: string) => paint(PAPER, value)
  const row = (face: string, stub: string) =>
    `${frame('│')}${fill(face, FACE)}${paint(ASH, '┊')}${fill(stub, STUB)}${frame('│')}`
  const trip = (label: string, from: string, fromRgb: Rgb, to: string, toRgb: Rgb) =>
    `  ${paint(ASH, label)}${paint(fromRgb, from)}${paint(ASH, '→')}${paint(toRgb, to)}`
  const bar = '▓▓▓▓▒▒░░· ·  ·'
  const face = [
    '',
    `   ${paint(AMBER, 'MUSÉE 2046', true)}${' '.repeat(32)}${paint(ASH, 'curl-moi ça')}`,
    '',
    ...NUMERALS.map((line) => `   ${numeralRow(line)}`),
    '',
    `   ${paint(ASH, 'les réussites de l’humanité, de 2006 à 2046')}`,
  ]
  const stub = [
    '',
    `  ${paint(AMBER, 'BILLET N° 2046', true)}`,
    `  ${paint(ASH, 'aller-retour')}`,
    '',
    trip('aller  ', '2026', AMBER, '2046', VIOLET),
    trip('retour ', '2046', VIOLET, '2026', AMBER),
    '',
    `  ${paint(ASH, 'souvenirs')}`,
    `  ${Array.from(bar, (char, i) => paint(memory(i / (bar.length - 1)), char)).join('')}`,
    `  ${paint(ASH, '46 % restants')}`,
    '',
  ]
  return [
    frame(`╭${'─'.repeat(FACE)}┬${'─'.repeat(STUB)}╮`),
    ...face.map((line, i) => row(line, stub[i] ?? '')),
    frame(`╰${'─'.repeat(FACE)}┴${'─'.repeat(STUB)}╯`),
  ]
}

/** The stops of the visit. The hall panel (web/src/defis/terminal) lists the same ones. */
function homeStops(origin: string): { note: string; command: string }[] {
  return [
    { note: 'les salles, allumées ou éteintes', command: `curl ${origin}/salles` },
    { note: 'une salle et ses œuvres', command: `curl ${origin}/salle/climat` },
    { note: 'une œuvre : son ID se lit dans sa salle', command: `curl ${origin}/expo/ID` },
    { note: 'rallumer une salle, ici et sur le site', command: `curl -X POST ${origin}/api/rooms/climat/light` },
  ]
}

export function renderHome(origin: string): string {
  return [
    ...ticket(),
    '',
    '  En 2026, un prompt vous a montré 2046, puis vous a ramené ici.',
    '  Ce musée garde ce que vous avez vu : nos réussites, de 2006 à 2046.',
    '  Visitez-le vite. Vos souvenirs du futur s’effacent déjà.',
    '',
    `  ${paint(AMBER, 'PARCOURS', true)}  ${paint(ASH, 'copiez une ligne curl dans votre terminal')}`,
    ...homeStops(origin).flatMap(({ note, command: line }, i) => [
      `  ${paint(AMBER, `# ${String(i + 1).padStart(2, '0')}`)}  ${paint(ASH, note)}`,
      `  ${strong(line)}`,
    ]),
    '',
    `  ${paint(ASH, 'Le même musée, en images :')} ${origin}`,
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
