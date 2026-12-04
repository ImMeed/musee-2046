// Browser twin of the curl opening screen (server/src/terminal/render.ts).
// The ticket below is built cell for cell like renderHome's; Panel.test.tsx
// checks the hand-set numerals and the stops against the server source.

export type Rgb = readonly [number, number, number]
export const AMBER: Rgb = [224, 160, 64]
export const VIOLET: Rgb = [155, 127, 230]
export const ASH: Rgb = [138, 135, 152]
export const PAPER: Rgb = [150, 132, 104]

/** One run of text in the preview. `cells` renders block glyphs as pixels. */
export interface Seg {
  text: string
  rgb?: Rgb
  bold?: boolean
  cells?: boolean
}

export const NUMERALS = [
  ' ▄████▄     ▄████▄        ▄█▓     ▄░░▒▒▄  ·     ·  ·',
  '▀▀    ██   ██    ██     ▄▓▀▓▒    ▒▒    ▀·   ░',
  '    ▄█▀    ██    ██   ▄▓▀  █▓    ▒░▄▒░░░ ··    ·',
  '  ▄█▀      ██    ██   ██▄▄▄█▓▄   ▒▒    ░░       ·',
  '▄█▀        ██    ██   ▀▀▀▀▀█▒▀   ▒▒    ░░· ·   ·',
  '████████    ▀████▀         ▓▒     ▀▒▒▒░░',
] as const

export const PITCH = [
  'En 2026, un prompt vous a montré 2046, puis vous a ramené ici.',
  'Ce musée garde ce que vous avez vu : nos réussites, de 2006 à 2046.',
  'Visitez-le vite. Vos souvenirs du futur s’effacent déjà.',
] as const

/** The jury's root command, then the stops listed on the curl screen. */
export function stops(origin: string, room = 'climat', exhibit = 'ID'): { note: string; command: string }[] {
  return [
    { note: 'l’accueil, tel que le jury le voit', command: `curl -sL --max-time 10 ${origin}` },
    { note: 'toutes les salles et leur lumière', command: `curl -sL ${origin}/salles` },
    { note: 'une salle et ses œuvres', command: `curl -sL ${origin}/salle/${room}` },
    { note: 'une œuvre en détail', command: `curl -sL ${origin}/expo/${exhibit}` },
    { note: 'rallumer une salle, ici et sur le site', command: `curl -X POST ${origin}/api/rooms/${room}/light` },
    { note: 'crédits des modèles 3D', command: `curl -sL ${origin}/credits` },
  ]
}

const lerp = (a: number, b: number, t: number) => Math.round(a + (b - a) * t)
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
const memory = (t: number): Rgb => (t < 0.5 ? mix(AMBER, VIOLET, t * 2) : mix(VIOLET, ASH, t * 2 - 1))

function numeralTone(x: number): number {
  if (x <= 19) return 0
  if (x <= 33) return ((x - 19) / 14) * 0.5
  if (x <= 40) return 0.5 + ((x - 33) / 7) * 0.08
  return Math.min(1, 0.58 + ((x - 40) / 12) * 0.42)
}

const FACE = 57
const STUB = 19
const width = (segs: Seg[]) => segs.reduce((sum, seg) => sum + Array.from(seg.text).length, 0)
const fill = (segs: Seg[], to: number): Seg[] => [...segs, { text: ' '.repeat(Math.max(0, to - width(segs))) }]

function numeralRow(row: string): Seg[] {
  return Array.from(row, (char, x) => ({
    text: char,
    rgb: memory(Math.round(numeralTone(x) * 12) / 12),
    cells: true,
  }))
}

/** The ticket, row by row, exactly as the terminal draws it. */
export function ticketRows(): Seg[][] {
  const trip = (label: string, from: string, fromRgb: Rgb, to: string, toRgb: Rgb): Seg[] => [
    { text: '  ' },
    { text: label, rgb: ASH },
    { text: from, rgb: fromRgb },
    { text: '→', rgb: ASH },
    { text: to, rgb: toRgb },
  ]
  const bar = Array.from('▓▓▓▓▒▒░░· ·  ·')
  const face: Seg[][] = [
    [],
    [{ text: '   ' }, { text: 'MUSÉE 2046', rgb: AMBER, bold: true }, { text: ' '.repeat(32) }, { text: 'curl-moi ça', rgb: ASH }],
    [],
    ...NUMERALS.map((row) => [{ text: '   ' }, ...numeralRow(row)]),
    [],
    [{ text: '   ' }, { text: 'les réussites de l’humanité, de 2006 à 2046', rgb: ASH }],
  ]
  const stub: Seg[][] = [
    [],
    [{ text: '  ' }, { text: 'BILLET N° 2046', rgb: AMBER, bold: true }],
    [{ text: '  ' }, { text: 'aller-retour', rgb: ASH }],
    [],
    trip('aller  ', '2026', AMBER, '2046', VIOLET),
    trip('retour ', '2046', VIOLET, '2026', AMBER),
    [],
    [{ text: '  ' }, { text: 'souvenirs', rgb: ASH }],
    [{ text: '  ' }, ...bar.map((char, i) => ({ text: char, rgb: memory(i / (bar.length - 1)), cells: true }))],
    [{ text: '  ' }, { text: '46 % restants', rgb: ASH }],
    [],
  ]
  const frame = (text: string): Seg => ({ text, rgb: PAPER })
  return [
    [frame(`╭${'─'.repeat(FACE)}┬${'─'.repeat(STUB)}╮`)],
    ...face.map((segs, i) => [
      frame('│'),
      ...fill(segs, FACE),
      { text: '┊', rgb: ASH },
      ...fill(stub[i] ?? [], STUB),
      frame('│'),
    ]),
    [frame(`╰${'─'.repeat(FACE)}┴${'─'.repeat(STUB)}╯`)],
  ]
}

export const css = (rgb: Rgb, alpha = 1) => `rgb(${rgb.join(' ')} / ${alpha})`
