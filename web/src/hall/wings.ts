import type { HallWing } from '../hall3d/targets'
import { ROOM_IDS } from '../shared/types'
import type { Room, RoomId } from '../shared/types'

/** Titles used until the museum has loaded, or for a room it does not list. */
const FALLBACK_TITLES: Record<RoomId, string> = {
  sante: 'Santé',
  espace: 'Espace',
  numerique: 'Numérique',
  climat: 'Climat',
  societe: 'Société',
}

/** Every wing is always in the hall, in the fixed hall order. */
export function hallWings(rooms: readonly Room[]): HallWing[] {
  return ROOM_IDS.map((room) => ({ room, title: rooms.find((r) => r.id === room)?.title ?? FALLBACK_TITLES[room] }))
}
