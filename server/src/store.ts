import type { Exhibit, ExhibitDraft, Museum, RoomId } from '../../web/src/shared/types.ts'

export interface KV {
  get(key: string): Promise<string | null>
  put(key: string, value: string): Promise<void>
}

export function slug(title: string): string {
  return title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export class Store {
  constructor(
    private readonly kv: KV,
    private readonly seed: Museum,
  ) {}

  private async readList<T>(key: string): Promise<T[]> {
    const raw = await this.kv.get(key)
    return raw ? (JSON.parse(raw) as T[]) : []
  }

  async museum(): Promise<Museum> {
    const added = await this.readList<Exhibit>('added')
    return { rooms: this.seed.rooms, exhibits: [...this.seed.exhibits, ...added] }
  }

  async add(draft: ExhibitDraft): Promise<Exhibit> {
    const added = await this.readList<Exhibit>('added')
    const taken = new Set([...this.seed.exhibits, ...added].map((e) => e.id))
    const base = slug(draft.title) || 'exhibit'
    let id = base
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`
    const exhibit: Exhibit = { ...draft, id, addedBy: 'docagent' }
    await this.kv.put('added', JSON.stringify([...added, exhibit]))
    return exhibit
  }

  litRooms(): Promise<RoomId[]> {
    return this.readList<RoomId>('lit')
  }

  async light(room: RoomId): Promise<RoomId[]> {
    const lit = await this.litRooms()
    if (lit.includes(room)) return lit
    const next = [...lit, room]
    await this.kv.put('lit', JSON.stringify(next))
    return next
  }
}

let seedCache: Promise<Museum> | undefined

export async function getStore(env: Env): Promise<Store> {
  seedCache ??= env.ASSETS.fetch('https://assets.local/data/exhibits.json').then(
    (res) => res.json() as Promise<Museum>,
  )
  try {
    return new Store(env.MUSEUM_KV, await seedCache)
  } catch (err) {
    seedCache = undefined
    throw err
  }
}
