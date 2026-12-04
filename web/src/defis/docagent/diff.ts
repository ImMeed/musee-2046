import type { ExhibitDraft, RoomId } from '../../shared/types'

export const ROOM_LABEL: Record<RoomId, string> = {
  sante: 'Santé',
  espace: 'Espace',
  numerique: 'Numérique',
  climat: 'Climat',
  societe: 'Société',
}

type Field = 'title' | 'year' | 'room' | 'kind' | 'summary' | 'body' | 'sources'

const FIELDS: { key: Field; label: string }[] = [
  { key: 'title', label: 'Titre' },
  { key: 'year', label: 'Année' },
  { key: 'room', label: 'Salle' },
  { key: 'kind', label: 'Type' },
  { key: 'summary', label: 'Résumé' },
  { key: 'body', label: 'Texte' },
  { key: 'sources', label: 'Sources' },
]

export interface FieldDiff {
  key: Field
  label: string
  before: string
  after: string
  changed: boolean
}

export function fieldText(draft: ExhibitDraft, key: Field): string {
  switch (key) {
    case 'room':
      return ROOM_LABEL[draft.room]
    case 'kind':
      return draft.kind === 'real' ? 'réel' : 'imaginé'
    case 'sources':
      return draft.sources.join('\n')
    case 'year':
      return String(draft.year)
    default:
      return draft[key]
  }
}

export function diffDrafts(before: ExhibitDraft | null, after: ExhibitDraft): FieldDiff[] {
  return FIELDS.map(({ key, label }) => {
    const b = before ? fieldText(before, key) : ''
    const a = fieldText(after, key)
    return { key, label, before: b, after: a, changed: b !== a }
  })
}

export function toJson(draft: ExhibitDraft): string {
  return JSON.stringify(draft, null, 2)
}

export function toMarkdown(draft: ExhibitDraft): string {
  const lines = [
    `# ${draft.title}`,
    '',
    `*${ROOM_LABEL[draft.room]} · ${draft.year} · ${draft.kind === 'real' ? 'réel' : 'imaginé'}*`,
    '',
    `> ${draft.summary}`,
    '',
    draft.body,
  ]
  if (draft.sources.length > 0) lines.push('', '## Sources', '', ...draft.sources.map((s) => `- ${s}`))
  return `${lines.join('\n')}\n`
}

export function fileSlug(title: string): string {
  const s = title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return s || 'fiche'
}

export function download(filename: string, mime: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
