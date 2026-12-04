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

function numeralTone(x: number): number {
  if (x <= 19) return 0
  if (x <= 33) return ((x - 19) / 14) * 0.5
  if (x <= 40) return 0.5 + ((x - 33) / 7) * 0.08
  return Math.min(1, 0.58 + ((x - 40) / 12) * 0.42)
}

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

const FACE = 57
const STUB = 19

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
    ...homeStops(origin).flatMap(({ note, command }, i) => [
      `  ${paint(AMBER, `# ${String(i + 1).padStart(2, '0')}`)}  ${paint(ASH, note)}`,
      `  ${strong(command)}`,
    ]),
    '',
    `  ${paint(ASH, 'Le même musée, en images :')} ${origin}`,
    '',
  ].join('\n')
}
