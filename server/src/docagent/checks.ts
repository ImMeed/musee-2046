import type { Exhibit, ExhibitDraft } from '../../../web/src/shared/types.ts'
import type { ReviewIssue } from '../../../web/src/defis/docagent/types.ts'
import { validateDraft } from '../models.ts'
import { slug } from '../store.ts'

const STOP_WORDS = new Set([
  'les', 'des', 'une', 'aux', 'dans', 'pour', 'avec', 'sur', 'par', 'est', 'que', 'qui', 'the', 'and', 'ses', 'son', 'leur',
])

const tokens = (title: string): Set<string> =>
  new Set(slug(title).split('-').filter((t) => t.length > 2 && !STOP_WORDS.has(t)))

function similarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let shared = 0
  for (const t of a) if (b.has(t)) shared++
  return shared / (a.size + b.size - shared)
}

const NEAR_DUPLICATE = 0.6

export function checkDraft(draft: ExhibitDraft, existing: Exhibit[]): ReviewIssue[] {
  const issues: ReviewIssue[] = []
  const error = (message: string) => issues.push({ level: 'error', message })
  const warning = (message: string) => issues.push({ level: 'warning', message })

  const validation = validateDraft(draft)
  if (!validation.ok) {
    for (const message of validation.errors) {
      if (message.startsWith('year:') || message.startsWith('sources: at least')) continue
      error(`Fiche invalide — ${message}`)
    }
  }

  if (!Number.isInteger(draft.year) || draft.year < 2006 || draft.year > 2046) {
    error(`L'année ${draft.year} est hors de la période du musée (2006–2046).`)
  } else if (draft.kind === 'real' && draft.year > 2026) {
    warning(`Un exposé « réel » doit dater de 2006–2026, pas de ${draft.year}. Passez-le en « imaginé » ou corrigez l'année.`)
  } else if (draft.kind === 'imagined' && draft.year <= 2026) {
    warning(`Un exposé « imaginé » se situe en 2027–2046, pas en ${draft.year}.`)
  }

  if (draft.kind === 'real' && draft.sources.length === 0) {
    error('Aucune source : un exposé réel exige au moins une URL vérifiable.')
  }
  if (draft.body.trim() === '') warning('Le corps du texte est vide.')

  const ownSlug = slug(draft.title)
  const ownTokens = tokens(draft.title)
  for (const other of existing) {
    if (ownSlug !== '' && slug(other.title) === ownSlug) {
      error(`Le titre « ${other.title} » existe déjà dans le musée (/expo/${other.id}).`)
    } else if (similarity(ownTokens, tokens(other.title)) >= NEAR_DUPLICATE) {
      warning(`Titre très proche de « ${other.title} » (/expo/${other.id}) : doublon possible.`)
    }
  }
  return issues
}
