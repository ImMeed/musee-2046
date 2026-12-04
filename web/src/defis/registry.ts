import { lazy } from 'react'
import type { ComponentType, LazyExoticComponent } from 'react'

export type DefiId = 'musee' | 'guard' | 'terminal' | 'docagent' | 'halloffame' | 'visitors'

export interface DefiEntry {
  id: DefiId
  label: string
  object: string
  hotspot: { x: number; y: number }
  Panel: LazyExoticComponent<ComponentType<{ onClose: () => void }>>
}

export const defis: DefiEntry[] = [
  { id: 'musee', label: 'Les salles', object: 'Archway to the rooms', hotspot: { x: 50, y: 42 }, Panel: lazy(() => import('./musee/Panel')) },
  { id: 'guard', label: 'Le gardien', object: "Guard's booth", hotspot: { x: 18, y: 62 }, Panel: lazy(() => import('./guard/Panel')) },
  { id: 'terminal', label: 'Le terminal', object: 'Old CRT terminal', hotspot: { x: 82, y: 62 }, Panel: lazy(() => import('./terminal/Panel')) },
  { id: 'docagent', label: 'Le bureau du conservateur', object: "Curator's desk + typewriter", hotspot: { x: 50, y: 80 }, Panel: lazy(() => import('./docagent/Panel')) },
  { id: 'halloffame', label: 'Le panthéon', object: 'Hall of Fame scoreboard', hotspot: { x: 80, y: 30 }, Panel: lazy(() => import('./halloffame/Panel')) },
  { id: 'visitors', label: 'Le mur des visiteurs', object: "Live visitors' wall", hotspot: { x: 20, y: 30 }, Panel: lazy(() => import('./visitors/Panel')) },
]
