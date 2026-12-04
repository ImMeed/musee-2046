import type { RoomId } from '../shared/types'

export type PieceKind = 'painting' | 'sculpture' | 'pyramid'

export interface WingPiece {
  kind: PieceKind
  /** Shown on the stop card and the inspection panel. */
  label: string
  name: string
}

/** The museum piece standing where each wing's door used to be; it still leads into that room. */
export const WING_PIECES: Record<RoomId, WingPiece> = {
  sante: { kind: 'sculpture', label: 'Sculpture', name: 'Le Nœud du soin' },
  espace: { kind: 'painting', label: 'Peinture', name: 'Nébuleuse 2046' },
  numerique: { kind: 'pyramid', label: 'Pyramide', name: 'La Pyramide de verre' },
  climat: { kind: 'painting', label: 'Peinture', name: 'Aube sur la banquise' },
  societe: { kind: 'sculpture', label: 'Sculpture', name: 'Amphore des communs' },
}
