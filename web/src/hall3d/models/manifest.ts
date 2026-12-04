import { useEffect, useState } from 'react'
import type { Vec3 } from '../camera'

export type PropName = 'bench' | 'rope' | 'column' | 'crt' | 'desk' | 'typewriter' | 'scoreboard' | 'display-case'
export type Slot = 'sentinel' | 'texture:floor' | `prop:${PropName}` | `highlight:${string}` | `image:${string}`

export interface ModelEntry {
  slot: Slot
  file: string
  source: string
  licence: 'CC0-1.0' | 'CC-BY-4.0' | 'NASA-media'
  author: string
  scale: number
  position?: Vec3
  rotation?: Vec3
  animations?: { idle?: string; talk?: string }
}

export const MANIFEST_URL = '/models/manifest.json'

const PROPS: readonly string[] = ['bench', 'rope', 'column', 'crt', 'desk', 'typewriter', 'scoreboard', 'display-case']
// NASA-media: NASA 3D Resources carry no CC licence, only NASA's media usage guidelines.
const LICENCES: readonly string[] = ['CC0-1.0', 'CC-BY-4.0', 'NASA-media']

function isSlot(value: unknown): value is Slot {
  if (typeof value !== 'string') return false
  if (value === 'sentinel' || value === 'texture:floor') return true
  if (value.startsWith('prop:')) return PROPS.includes(value.slice(5))
  const named = ['highlight:', 'image:'].find((prefix) => value.startsWith(prefix))
  return named !== undefined && value.length > named.length
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''

const isVec3 = (v: unknown): v is Vec3 =>
  Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n))

type Parsed = { entry: ModelEntry } | { reason: string }

function parseEntry(raw: unknown): Parsed {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { reason: 'entry is not an object' }
  const o = raw as Record<string, unknown>
  if (!isSlot(o.slot)) return { reason: `unknown slot ${JSON.stringify(o.slot)}` }
  if (!LICENCES.includes(o.licence as string)) return { reason: `licence not allowed: ${JSON.stringify(o.licence)}` }
  if (!isText(o.author)) return { reason: 'missing author' }
  if (!isText(o.file)) return { reason: 'missing file' }
  if (!isText(o.source)) return { reason: 'missing source' }
  if (typeof o.scale !== 'number' || !(o.scale > 0) || !Number.isFinite(o.scale)) {
    return { reason: 'scale must be a positive number' }
  }
  if (o.position !== undefined && !isVec3(o.position)) return { reason: 'position must be [x, y, z]' }
  if (o.rotation !== undefined && !isVec3(o.rotation)) return { reason: 'rotation must be [x, y, z]' }

  const entry: ModelEntry = {
    slot: o.slot,
    file: o.file,
    source: o.source,
    licence: o.licence as ModelEntry['licence'],
    author: o.author,
    scale: o.scale,
  }
  if (o.position !== undefined) entry.position = o.position as Vec3
  if (o.rotation !== undefined) entry.rotation = o.rotation as Vec3
  if (o.animations !== undefined) {
    if (typeof o.animations !== 'object' || o.animations === null) return { reason: 'animations must be an object' }
    const { idle, talk } = o.animations as Record<string, unknown>
    if ((idle !== undefined && !isText(idle)) || (talk !== undefined && !isText(talk))) {
      return { reason: 'animation names must be strings' }
    }
    entry.animations = { ...(idle !== undefined && { idle }), ...(talk !== undefined && { talk }) }
  }
  return { entry }
}

export function parseManifest(input: unknown): {
  entries: Map<Slot, ModelEntry>
  rejected: { index: number; reason: string }[]
} {
  const entries = new Map<Slot, ModelEntry>()
  const rejected: { index: number; reason: string }[] = []
  if (!Array.isArray(input)) return { entries, rejected: [{ index: -1, reason: 'manifest is not an array' }] }

  input.forEach((raw, index) => {
    const parsed = parseEntry(raw)
    if ('reason' in parsed) {
      rejected.push({ index, reason: parsed.reason })
    } else if (entries.has(parsed.entry.slot)) {
      rejected.push({ index, reason: `duplicate slot ${parsed.entry.slot}` })
    } else {
      entries.set(parsed.entry.slot, parsed.entry)
    }
  })
  return { entries, rejected }
}

let pending: Promise<Map<Slot, ModelEntry>> | null = null

export function loadManifest() {
  pending ??= fetch(MANIFEST_URL)
    .then((res) => (res.ok ? res.json() : []))
    .then((json) => parseManifest(json).entries)
    .catch(() => new Map<Slot, ModelEntry>())
  return pending
}

/** Forgets the fetched manifest so the next `useManifest` fetches again (tests). */
export function resetManifestCache() {
  pending = null
}

export function useManifest(): Map<Slot, ModelEntry> {
  const [entries, setEntries] = useState(() => new Map<Slot, ModelEntry>())
  useEffect(() => {
    let live = true
    void loadManifest().then((loaded) => {
      if (live) setEntries(loaded)
    })
    return () => {
      live = false
    }
  }, [])
  return entries
}
