import { useSyncExternalStore } from 'react'

export type GuardMood =
  | 'idle'
  | 'thinking'
  | 'speaking'
  | 'verdict:humain'
  | 'verdict:IA'
  | 'verdict:indécis'

let mood: GuardMood = 'idle'
const listeners = new Set<() => void>()

export function setGuardMood(next: GuardMood): void {
  if (next === mood) return
  mood = next
  for (const listener of [...listeners]) listener()
}

export function getGuardMood(): GuardMood {
  return mood
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useGuardMood(): GuardMood {
  return useSyncExternalStore(subscribe, getGuardMood, getGuardMood)
}

export function visorColor(m: GuardMood): string {
  if (m === 'verdict:humain') return '#ffb347'
  if (m === 'verdict:IA') return '#5ee6e0'
  return '#ece8df'
}

export function visorFlicker(m: GuardMood): boolean {
  return m === 'verdict:indécis'
}
