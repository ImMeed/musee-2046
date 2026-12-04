export const AWAKE_KEY = 'musee2046.awake'
export const LIGHTS_KEY = 'musee2046.lights'
export const REPLAY_EVENT = 'musee2046:wake-replay'

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // storage unavailable (private mode): the story just replays next visit
  }
}

export function replayWakeUp() {
  writeStorage(AWAKE_KEY, null)
  window.dispatchEvent(new Event(REPLAY_EVENT))
}
