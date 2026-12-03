const MIN_SAMPLES = 30
const MIN_FPS = 40

export function qualityFrom(frameMs: number[]): 'high' | 'low' {
  if (frameMs.length < MIN_SAMPLES) return 'low'
  const meanMs = frameMs.reduce((sum, ms) => sum + ms, 0) / frameMs.length
  return 1000 / meanMs < MIN_FPS ? 'low' : 'high'
}
