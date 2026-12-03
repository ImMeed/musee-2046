export interface Credit {
  slot: string
  author: string
  licence: string
  source: string
}

const MANIFEST_URL = 'https://assets.local/models/manifest.json'

const text = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''

function parseCredits(input: unknown): Credit[] {
  if (!Array.isArray(input)) return []
  return input.flatMap((raw): Credit[] => {
    if (typeof raw !== 'object' || raw === null) return []
    const { slot, author, licence, source } = raw as Record<string, unknown>
    return text(slot) && text(author) && text(licence) && text(source) ? [{ slot, author, licence, source }] : []
  })
}

/** A missing, unreadable or invalid manifest means no external model, never an error. */
export async function loadCredits(assets: Pick<Fetcher, 'fetch'> | undefined): Promise<Credit[]> {
  if (!assets) return []
  try {
    const res = await assets.fetch(MANIFEST_URL)
    return res.ok ? parseCredits(await res.json()) : []
  } catch {
    return []
  }
}
